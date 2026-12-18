// Package tracks is the self-hosted music pool's server side (#266, ADR-0015):
// one global library of uploaded MP3s that every signed-in rider browses, with
// the audio on disk and the metadata in Postgres.
//
// Three departures from ADR-0015, each cheaper than what it replaces:
//
//   - Duration is measured from the file's own frames rather than taken from
//     the uploading browser's `audio.duration`. #877 already wrote that walker
//     for the soundboard; a number the client supplies is also a number the
//     client can get wrong.
//   - MP3-only is enforced by the same walker, so "is this an MP3" and "how
//     long is it" are one answer rather than two guesses.
//   - A duplicate upload returns the existing track and stores nothing, so it
//     charges nobody's quota. The ADR says duplicates dedupe to one file; this
//     is what that means for the row.
package tracks

import (
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/inflight"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

const (
	// MaxRiderBytes is ADR-0015's quota: 2 GB per rider.
	MaxRiderBytes = 2 << 30

	// maxUploadBytes bounds the read before anything is measured — the trust
	// boundary, not a length rule. Ten minutes of MPEG 1 Layer III at its top
	// bitrate is 320 kbps x 600 s ~ 24 MB; the rest is slack for an ID3 tag
	// carrying cover art. A DJ set longer than that is not what this is for.
	maxUploadBytes = 48 << 20

	// uploadReadBudget is how long one upload may take to arrive — an
	// operational guard, not a product number. The 48 MB cap inside it needs
	// about 0.64 Mbit/s of uplink; an ordinary track needs a tenth of that.
	uploadReadBudget = 10 * time.Minute

	// A title has to fit a queue row and a now-playing line.
	maxTextRunes = 200

	// A tag is a word or two on a chip, and a track wears a handful. Both are
	// bounds on what can be stored, not a taxonomy — ADR-0015 is explicit that
	// there isn't one.
	maxTagRunes = 40
	maxTags     = 20

	// The pool is browsed a page at a time; the client asks, this bounds it.
	defaultLimit = 100
	maxLimit     = 500
)

// Auth is the signed-in gate, satisfied by *auth.Service.
type Auth interface {
	RequireUser(w http.ResponseWriter, r *http.Request, signInMessage string) (db.User, bool)
}

type Service struct {
	store *store.Store
	auth  Auth
	log   *slog.Logger
	dir   string
	// House radio's records (radio.go), read-only.
	radioDir string
	// One upload per rider in flight (#2862).
	uploading inflight.Set
}

// RemoveBlobs deletes stored audio nothing points at any more — the purge's
// half of #1897, after the rows went with the account. Best effort: a file
// that will not go is disk to reclaim and a log line, never a failed delete.
func (s *Service) RemoveBlobs(shas []string) {
	for _, sha := range shas {
		if err := s.remove(sha); err != nil {
			s.log.Error("track file remove after purge", "err", err, "sha", sha)
		}
	}
}

func New(st *store.Store, a Auth, log *slog.Logger) *Service {
	dir := os.Getenv("WATTROOM_TRACKS_DIR")
	if dir == "" {
		dir = "tracks"
	}
	radio := os.Getenv("WATTROOM_RADIO_DIR")
	if radio == "" {
		radio = "radio"
	}
	return &Service{store: st, auth: a, log: log, dir: dir, radioDir: radio}
}

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/tracks", s.handleUpload)
	mux.HandleFunc("GET /api/tracks", s.handleList)
	mux.HandleFunc("GET /api/tracks/{id}/audio", s.handleAudio)
	mux.HandleFunc("PATCH /api/tracks/{id}", s.handleUpdate)
	mux.HandleFunc("DELETE /api/tracks/{id}", s.handleDelete)
	mux.HandleFunc("GET /api/radio/{file}", s.handleRadio)
}

func (s *Service) me(w http.ResponseWriter, r *http.Request) (db.User, bool) {
	return s.auth.RequireUser(w, r, "Sign in to use your library.")
}

type trackJSON struct {
	Id         string   `json:"id"`
	Title      string   `json:"title"`
	Artist     string   `json:"artist,omitempty"`
	Album      string   `json:"album,omitempty"`
	DurationMs int32    `json:"durationMs"`
	SizeBytes  int32    `json:"sizeBytes"`
	Bpm        int16    `json:"bpm,omitempty"`
	Tags       []string `json:"tags"`
	UploadedBy string   `json:"uploadedBy,omitempty"`
	CreatedAt  string   `json:"createdAt"`
}

// tagJSON is a shelf label: the tag and how many tracks wear it.
type tagJSON struct {
	Tag    string `json:"tag"`
	Tracks int64  `json:"tracks"`
}

func toJSON(t db.Track, uploader string) trackJSON {
	out := trackJSON{
		Id: store.UUIDString(t.ID), Title: t.Title, Artist: t.Artist, Album: t.Album,
		DurationMs: t.DurationMs, SizeBytes: t.SizeBytes,
		// Never nil: a track with no tags is `[]` rather than `null`, so the
		// client can iterate it without asking which one it got.
		Tags:       append([]string{}, t.Tags...),
		UploadedBy: uploader,
		CreatedAt:  t.CreatedAt.Time.Format(time.RFC3339),
	}
	if t.Bpm != nil {
		out.Bpm = *t.Bpm
	}
	return out
}

/*
handleUpload takes the raw MP3 as the body and the filename as ?name=, the way
the soundboard takes a clip. Multipart would buy nothing here: there is one
file and one string, and the string is only a fallback for a missing ID3 title.

The gates run in the order that spends least on a body that will be refused:
one upload per rider at a time, the byte cap bounds the stream to disk (#2862
for both), the frame walk decides whether it is an MP3 at all, the content
address asks whether we already have it, and only then does the quota get
consulted.
*/

/*
normalizeTags is what makes an array column enough on its own: two riders who
type "Italo Disco" and "italo disco " mean one tag, and the only thing that can
make them equal is that the stored string is equal. Lower-cased, collapsed,
de-duplicated, order preserved so a rider's own list reads the way they typed
it, and bounded on both axes.
*/

func (s *Service) handleList(w http.ResponseWriter, r *http.Request) {
	me, ok := s.me(w, r)
	if !ok {
		return
	}
	limit, offset := defaultLimit, 0
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 {
		limit = min(n, maxLimit)
	}
	if n, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && n > 0 {
		// Clamped inside int32 (audit 2026-09-09): the narrowing below wrapped
		// negative past 2^31 and Postgres refused the read.
		offset = min(n, 1_000_000)
	}
	// One tag, not a set: narrowing by two at once is a query nobody has asked
	// for, and the facet row is one click deep.
	// ponytail: single tag. Take a repeated ?tag= into an `@>` array containment
	// clause if riders start combining them.
	tag := ""
	if picked := normalizeTags([]string{r.URL.Query().Get("tag")}); len(picked) == 1 {
		tag = picked[0]
	}
	search := searchQuery(r.URL.Query().Get("q"))
	// Asked from a voice channel's add box (#4711): a search reaches the
	// tracks of everyone who may enter that channel. Without a query it is
	// the rider's own shelf, as ever: a crew-mate's library is found by
	// name, never listed.
	if channel, err := store.ParseUUID(r.URL.Query().Get("channel")); err == nil && search != "" {
		s.listForChannel(w, r, me, channel, search, limit)
		return
	}
	rows, err := s.store.Queries.ListTracks(r.Context(), db.ListTracksParams{
		UploadedBy: me.ID,
		Search:     search,
		Tag:        tag,
		Lim:        int32(limit), Off: int32(offset), //nolint:gosec // limit and offset both clamped above
	})
	if err != nil {
		httpx.Fail(w, s.log, "track list", err, "Your library could not be read.")
		return
	}
	// The shelf labels, over the whole pool rather than this page: a rider
	// filtering to one tag still needs the others to get back out.
	facets, err := s.store.Queries.TrackTagCounts(r.Context(), me.ID)
	if err != nil {
		httpx.Fail(w, s.log, "track tag counts", err, "Your library could not be read.")
		return
	}
	out := make([]trackJSON, 0, len(rows))
	for _, row := range rows {
		out = append(out, toJSON(db.Track{
			ID: row.ID, Sha256: row.Sha256, UploadedBy: row.UploadedBy,
			Title: row.Title, Artist: row.Artist, Album: row.Album,
			DurationMs: row.DurationMs, SizeBytes: row.SizeBytes,
			Bpm: row.Bpm, Tags: row.Tags, CreatedAt: row.CreatedAt,
		}, row.UploadedByName))
	}
	tags := make([]tagJSON, 0, len(facets))
	for _, f := range facets {
		tags = append(tags, tagJSON{Tag: f.Tag, Tracks: f.Tracks})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tracks": out, "tags": tags})
}

// listForChannel answers a search from a voice channel: the asker's own
// matches first, then their channel-mates'. A song two riders both uploaded
// is one hit, the asker's copy when they have one.
func (s *Service) listForChannel(w http.ResponseWriter, r *http.Request, me db.User, channel pgtype.UUID, search string, limit int) {
	rows, err := s.store.Queries.SearchChannelTracks(r.Context(), db.SearchChannelTracksParams{
		Search: search, ChannelID: channel, UserID: me.ID,
		Lim: int32(limit), //nolint:gosec // clamped by the caller
	})
	if err != nil {
		httpx.Fail(w, s.log, "channel track search", err, "The library could not be searched.")
		return
	}
	out := make([]trackJSON, 0, len(rows))
	seen := make(map[string]bool, len(rows))
	for _, row := range rows {
		if seen[row.Sha256] {
			continue
		}
		seen[row.Sha256] = true
		// Whose it is, only when it is somebody else's.
		uploader := row.UploadedByName
		if row.UploadedBy == me.ID {
			uploader = ""
		}
		out = append(out, toJSON(db.Track{
			ID: row.ID, Sha256: row.Sha256, UploadedBy: row.UploadedBy,
			Title: row.Title, Artist: row.Artist, Album: row.Album,
			DurationMs: row.DurationMs, SizeBytes: row.SizeBytes,
			Bpm: row.Bpm, Tags: row.Tags, CreatedAt: row.CreatedAt,
		}, uploader))
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tracks": out, "tags": []tagJSON{}})
}

// handleAudio serves the file itself. http.ServeContent gives range requests,
// seeking and caching for free — which is the whole reason ADR-0015 puts the
// audio on disk rather than in a bytea column.
func (s *Service) handleAudio(w http.ResponseWriter, r *http.Request) {
	me, ok := s.me(w, r)
	if !ok {
		return
	}
	// Not s.track: playing is wider than browsing (#1095). Every rider in a
	// room fetches whatever pool track the deck is on, so an uploader-only
	// scope here would play a queued track for its owner and nobody else.
	row, ok := s.playable(w, r, me)
	if !ok {
		return
	}
	f, info, err := s.open(row.Sha256)
	if err != nil {
		httpx.Fail(w, s.log, "track open", err, "That track could not be played.", "sha", row.Sha256)
		return
	}
	defer func() { _ = f.Close() }()
	// Login-gated and never public (ADR-0015's copyright fence), so this must
	// not end up in a shared cache between riders.
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.Header().Set("Content-Type", "audio/mpeg")
	http.ServeContent(w, r, row.Title+".mp3", info.ModTime(), f)
}

func (s *Service) handleUpdate(w http.ResponseWriter, r *http.Request) {
	me, ok := s.me(w, r)
	if !ok {
		return
	}
	row, ok := s.track(w, r, me)
	if !ok {
		return
	}
	var req struct {
		Title  string   `json:"title"`
		Artist string   `json:"artist"`
		Album  string   `json:"album"`
		Bpm    *int16   `json:"bpm"`
		Tags   []string `json:"tags"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	title := clip(req.Title)
	if title == "" {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"A track needs a title.", "title")
		return
	}
	if req.Bpm != nil && (*req.Bpm <= 0 || *req.Bpm >= 400) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"A BPM is between 1 and 399.", "bpm")
		return
	}
	updated, err := s.store.Queries.UpdateTrack(r.Context(), db.UpdateTrackParams{
		ID: row.ID, UploadedBy: me.ID,
		Title: title, Artist: clip(req.Artist), Album: clip(req.Album), Bpm: req.Bpm,
		// Normalized rather than rejected: a rider typing "Italo Disco, italo
		// disco" made one tag, and telling them off for it would be the
		// taxonomy ADR-0015 says not to build.
		Tags: normalizeTags(req.Tags),
	})
	if err != nil {
		httpx.Fail(w, s.log, "track update", err, "The track could not be saved.", "track", store.UUIDString(row.ID))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, toJSON(updated, me.DisplayName))
}

func (s *Service) handleDelete(w http.ResponseWriter, r *http.Request) {
	me, ok := s.me(w, r)
	if !ok {
		return
	}
	row, ok := s.track(w, r, me)
	if !ok {
		return
	}
	gone, err := s.store.Queries.DeleteTrack(r.Context(), db.DeleteTrackParams{
		ID: row.ID, UploadedBy: me.ID,
	})
	if err != nil {
		httpx.Fail(w, s.log, "track delete", err, "The track could not be deleted.", "track", store.UUIDString(row.ID))
		return
	}
	// One blob per sha however many shelves hold it (#1095), so the file goes
	// only with the LAST row that points at it. Removing it while somebody
	// else still holds the row would break their playback, and nothing would
	// say so until they pressed play.
	if gone.Others > 0 {
		s.log.Info("track row deleted, file kept", "sha", gone.Sha256, "othersHolding", gone.Others)
	} else if err := s.remove(gone.Sha256); err != nil {
		// The row is gone, which is what the rider asked for. A file nothing
		// points at is disk to reclaim, not a failed request to report.
		s.log.Error("track file remove", "err", err, "sha", gone.Sha256)
	}
	w.WriteHeader(http.StatusNoContent)
}

// playable resolves {id} for LISTENING: the caller's own track, or one
// uploaded by somebody they share a room with. Same 404-not-403 rule as
// track() — a track outside the caller's reach is absent, not refused.
func (s *Service) playable(w http.ResponseWriter, r *http.Request, me db.User) (db.Track, bool) {
	var id pgtype.UUID
	if err := id.Scan(r.PathValue("id")); err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That track does not exist.")
		return db.Track{}, false
	}
	row, err := s.store.Queries.TrackPlayableBy(r.Context(), db.TrackPlayableByParams{ID: id, UserID: me.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That track does not exist.")
		return db.Track{}, false
	}
	if err != nil {
		httpx.Fail(w, s.log, "track playable", err, "That track could not be read.")
		return db.Track{}, false
	}
	return row, true
}

// track resolves {id} within the caller's own shelf and 404s on everything
// else (#1095). Scoping lives in the query, so a track belonging to someone
// else is not "forbidden" — it is absent. That distinction is the point:
// answering 403 would confirm to a stranger that the id names a real track.
func (s *Service) track(w http.ResponseWriter, r *http.Request, me db.User) (db.Track, bool) {
	var id pgtype.UUID
	if err := id.Scan(r.PathValue("id")); err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That track does not exist.")
		return db.Track{}, false
	}
	row, err := s.store.Queries.GetTrack(r.Context(), db.GetTrackParams{ID: id, UploadedBy: me.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That track does not exist.")
		return db.Track{}, false
	}
	if err != nil {
		httpx.Fail(w, s.log, "track get", err, "That track could not be read.")
		return db.Track{}, false
	}
	return row, true
}
