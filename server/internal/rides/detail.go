package rides

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/fitexport"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/stats"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/tokens"
	"github.com/natrontech/wattroom/server/internal/wallet"
)

// One past ride, opened (#503). The list is summaries; this is the single
// read ADR-0016 keeps the sample blob for — the trace, the zones and the
// numbers of one ride, plus what it won and where it was ridden.

type medalJSON struct {
	Kind string `json:"kind"`
	// Where it was won: the crew's name (#2558).
	CrewName  string `json:"crewName"`
	AwardedAt string `json:"awardedAt"`
}

// exportDestination is the one provider today; the column exists so a second
// is a row rather than a schema change (#799). Named here so the retry and
// the read cannot drift onto different strings.
const exportDestination = "strava"

// handleRetryExport puts a delivery that ran out of attempts back in the
// queue (#1158).
//
// It exists because no backoff survives an outage longer than itself: five
// attempts over a couple of hours covers most of them and not all, and what
// was there before was a dead row and a message telling the rider to
// reconnect an account that was never disconnected. This is the one big
// button errors.md asks for — the sweep does the rest, so there is no second
// delivery path to keep in step with the first.
func (s *Service) handleRetryExport(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That is not a ride id.")
		return
	}
	// The ride first, so somebody else's ride is not-found rather than a
	// silent no-op that reads like success.
	if _, err := s.store.Queries.GetRide(r.Context(), db.GetRideParams{ID: id, UserID: user.ID}); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That ride is not one of yours.")
		return
	} else if err != nil {
		httpx.Fail(w, s.log, "ride retry read failed", err, "That ride could not be loaded.")
		return
	}
	rows, err := s.store.Queries.RequeueRideExport(r.Context(), db.RequeueRideExportParams{
		RideID: id, Destination: exportDestination,
	})
	if err != nil {
		httpx.Fail(w, s.log, "ride retry failed", err, "That could not be queued. Try again.", "ride", store.UUIDString(id))
		return
	}
	if rows == 0 {
		// Nothing failed to retry: either it is already queued, or it went
		// through. Saying so beats a 200 that promises something happened.
		httpx.WriteError(w, http.StatusConflict, "conflict",
			"That ride is not waiting to be sent — it either went through or is already queued.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Service) handleExport(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	// A personal token reads summaries (ADR-0017); the per-second record,
	// heart rate included, and the Strava delivery record stay on the
	// account (#1757, ADR-0008, RESEARCH §13.5).
	if tokens.Bearer(r) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden",
			"A personal token reads ride summaries only — the second-by-second record stays on your account.")
		return
	}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That is not a ride id.")
		return
	}
	row, err := s.store.Queries.GetRide(r.Context(), db.GetRideParams{ID: id, UserID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That ride is not one of yours.")
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "ride export read failed", err, "That ride could not be loaded.")
		return
	}
	if len(row.Samples) == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This ride has no samples to export.")
		return
	}
	metrics, err := stats.DecodeSamples(row.Samples)
	if err != nil {
		httpx.Fail(w, s.log, "ride export samples unreadable", err, "That ride's samples could not be read.", "ride", store.UUIDString(row.ID))
		return
	}
	if len(metrics) == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This ride has no samples to export.")
		return
	}
	// The replay's distance is the record (ADR-0074), and the file ends on
	// it (#4269). Unread, the file keeps the metres the samples rode.
	var replayed *int32
	if road, err := s.store.Queries.GetRideRoad(r.Context(), db.GetRideRoadParams{ID: row.ID, UserID: user.ID}); err != nil {
		s.log.Warn("ride export road unreadable", "err", err, "ride", store.UUIDString(row.ID))
	} else {
		replayed = road.DistanceM
	}
	data, err := fitexport.Encode(fitexport.FromMetrics(row.StartedAt.Time, metrics, replayed))
	if err != nil {
		httpx.Fail(w, s.log, "ride export encode failed", err, "That ride could not be exported.")
		return
	}
	w.Header().Set("Content-Type", "application/vnd.ant.fit")
	// The activity file keeps what was ridden, not the rider's own name for
	// it (#4209): it is what Strava and the rest read, and they keep theirs.
	// A workout ridden over a road is the workout's, as its Strava title is.
	ridden := row.WorkoutName
	if row.WorkoutOwnName != nil {
		ridden = *row.WorkoutOwnName
	}
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", exportFilename(row.StartedAt.Time.In(stats.Zone(user.Timezone)), ridden)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(http.StatusOK)
	if _, err := w.Write(data); err != nil {
		s.log.Warn("ride export write failed", "err", err, "ride", store.UUIDString(row.ID))
	}
}

type rideDetailJSON struct {
	ID          string `json:"id"`
	WorkoutName string `json:"workoutName"`
	// The rider's own name for the ride (#4209), what the page titles it
	// with; absent where they gave none.
	Title string `json:"title,omitempty"`
	// The workout's own name where the road named the ride (#3055): what it
	// is titled by, the road said beside it.
	WorkoutOwnName string  `json:"workoutOwnName,omitempty"`
	StartedAt      string  `json:"startedAt"`
	Seconds        int     `json:"seconds"`
	AvgWatts       int     `json:"avgWatts"`
	NormWatts      int     `json:"normWatts"`
	Kj             int     `json:"kj"`
	Execution      float64 `json:"execution"`
	// #1143: false when the workout prescribed nothing to score, so a client
	// shows "not scored" rather than a percentage that means nothing.
	ExecutionScored bool `json:"executionScored"`
	Ftp             int  `json:"ftp"`
	Xp              int  `json:"xp"`
	// Per-ride opt-in (ADR-0024): the page shows and flips it (#1691).
	SharedWithFriends bool `json:"sharedWithFriends"`
	// The ride's own power curve (SPEC), computed at save; nil when the
	// stored blob has none (#1691).
	Curve *stats.Curve `json:"curve,omitempty"`
	// The crew it was ridden with and the voice channel it was ridden in
	// (#2443); nil for a solo ride.
	Crew    *placeJSON `json:"crew,omitempty"`
	Channel *placeJSON `json:"channel,omitempty"`
	// Ridden in a session, whether or not its crew is still there (#2630):
	// the list's `inSession`, so one sentence says where a ride was on both.
	InSession bool `json:"inSession,omitempty"`
	// Whether the rider may still enter the crew named above (#2630): a crew
	// they left, or that banned them, is named and not linked.
	CrewMember bool `json:"crewMember,omitempty"`
	// Medals this ride won, SPEC kinds — empty for a solo or unmedalled ride.
	Medals []medalJSON `json:"medals"`
	// The per-second series, watts always, hr/cadence when the ride carried
	// them. Empty if the blob cannot be read: the numbers are still true, and
	// a ride the rider wants gone must still open.
	Samples []sampleJSON `json:"samples"`
	// What the workout asked, block by block on its own clock (#4430): the
	// page draws the trace over them. Absent on a ride with no workout to
	// draw, and on one saved before rides kept their blocks.
	Blocks []stats.Block `json:"blocks,omitempty"`
	// A road ride's metres, the server's replay (#3053): what tells the page
	// its card is a poster (#3142). Absent off a road.
	DistanceM *int32 `json:"distanceM,omitempty"`
	// How it was ridden, ADR-0062's word (free, workout, bunch, race, game):
	// the eyebrow over the page's title (#3687). Absent on older rides.
	RideMode string `json:"rideMode,omitempty"`
	// The rider's own road it rode (#3874): what the page titles the ride
	// with and links back to. Absent off a road, on someone else's, or when
	// the route has since been deleted.
	Road *rideRoadJSON `json:"road,omitempty"`
	// Where this ride was sent, and whether it arrived. Absent when the ride
	// was never eligible — no Strava on the account, or auto-upload off.
	Export *exportJSON `json:"export,omitempty"`
	// What the rider said about it (#2328), both halves nullable. This read
	// is owner-scoped and bearer-refused above, which is the whole of
	// ADR-0055's enforcement — no other projection of a ride selects them.
	Feel feelJSON `json:"feel"`
	// What the ride put in the wallet (#4515), for a session's closing card,
	// which finds its ride here. Owner-scoped like the rest of this read, and
	// absent on a ride nothing paid.
	Batzen *wallet.Earned `json:"batzen,omitempty"`
}

// exportJSON is one delivery's durable state (#799): a rider who turned
// auto-upload on deserves to know whether the ride actually got there.
type exportJSON struct {
	Destination string `json:"destination"`
	// pending | delivered | failed.
	State string `json:"state"`
	// The remote's own id for it, once delivered — 0 until then.
	RemoteID int64 `json:"remoteId,omitempty"`
	// What went wrong last, while it is still going wrong.
	Error string `json:"error,omitempty"`
	// When the ride outgrew what was delivered (#2281) — absent unless it
	// did. AmendRide rebuilds a ride from a longer record after the session
	// closed (#1536) and the delivered copy is never re-sent, so this is the
	// moment the two came apart and the page says so.
	StaleSince string `json:"staleSince,omitempty"`
}

func (s *Service) handleGet(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	// A personal token reads summaries (ADR-0017); the per-second record,
	// heart rate included, and the Strava delivery record stay on the
	// account (#1757, ADR-0008, RESEARCH §13.5).
	if tokens.Bearer(r) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden",
			"A personal token reads ride summaries only — the second-by-second record stays on your account.")
		return
	}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That is not a ride id.")
		return
	}
	// Owner-scoped by the query: someone else's ride reads as absent, never
	// as forbidden — a 403 would confirm the ride exists.
	row, err := s.store.Queries.GetRide(r.Context(), db.GetRideParams{ID: id, UserID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That ride is not one of yours.")
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "ride read failed", err, "That ride could not be loaded.")
		return
	}
	medalRows, err := s.store.Queries.ListRideMedals(r.Context(), id)
	if err != nil {
		httpx.Fail(w, s.log, "ride medals read failed", err, "That ride could not be loaded.")
		return
	}

	out := rideDetailJSON{
		ID: store.UUIDString(row.ID), WorkoutName: row.WorkoutName, Title: titleOf(row.Title),
		WorkoutOwnName: titleOf(row.WorkoutOwnName),
		StartedAt:      row.StartedAt.Time.Format(time.RFC3339),
		Seconds:        int(row.Seconds), AvgWatts: int(row.AvgWatts),
		NormWatts: normWatts(row), Kj: int(row.Kj),
		Execution: float64(row.Execution), ExecutionScored: row.ExecutionScored, Ftp: int(row.FtpWatts), Xp: int(row.Xp),
		Medals:            make([]medalJSON, 0, len(medalRows)),
		SharedWithFriends: row.SharedAt.Valid,
		Samples:           []sampleJSON{},
		Feel:              feelJSON{RPE: row.Rpe, Note: row.Note},
	}
	var curve stats.Curve
	if json.Unmarshal(row.Curve, &curve) == nil && curve.Best5s > 0 {
		out.Curve = &curve
	}
	out.Crew, out.Channel = placeOf(row.CrewID, row.CrewName), placeOf(row.ChannelID, row.ChannelName)
	out.InSession = row.CrewID.Valid || row.ChannelID.Valid || row.SessionID.Valid
	out.CrewMember = row.CrewMember
	for _, medal := range medalRows {
		out.Medals = append(out.Medals, medalJSON{
			Kind: medal.Kind, CrewName: medal.CrewName,
			AwardedAt: medal.AwardedAt.Time.Format(time.RFC3339),
		})
	}
	// A missing row is the answer for every ride nobody tried to send.
	if export, exportErr := s.store.Queries.GetRideExport(r.Context(), db.GetRideExportParams{
		RideID: id, Destination: exportDestination,
	}); exportErr == nil {
		out.Export = &exportJSON{Destination: exportDestination, State: export.State}
		if export.RemoteID != nil {
			out.Export.RemoteID = *export.RemoteID
		}
		// Only while it is still going wrong: a delivered ride's last error is
		// a scar, not a status.
		if export.State != "delivered" && export.LastError != nil {
			out.Export.Error = *export.LastError
		}
		if export.StaleSince.Valid {
			out.Export.StaleSince = export.StaleSince.Time.Format(time.RFC3339)
		}
	}

	samples, err := stats.DecodeSamples(row.Samples)
	if err != nil {
		// One unreadable blob costs this ride its trace, not its page.
		s.log.Error("ride samples unreadable", "err", err, "ride", store.UUIDString(row.ID))
	}
	watts := make([]int, len(samples))
	for i, sample := range samples {
		watts[i] = sample.Watts
		// On a road, its place too: the page draws the ride's own Skyline
		// from it (#3639). The owner's read only, like the rest of the trace.
		out.Samples = append(out.Samples, sampleJSON{
			Watts: sample.Watts, HR: sample.HR, Cadence: sample.Cadence,
			M: sample.M, Alt: sample.Alt,
			// The workout second it was ridden at, so the page lays the trace
			// under the block it rode through a pause or a skip.
			Clock: sample.Clock,
		})
	}
	out.Blocks = s.blocksOf(row.ID, row.Blocks)
	// Measured against what its seconds earn, at the save's own answer to
	// "a group session?" (#3517), so a cap that held it can say so.
	group, err := s.store.Queries.RideGroupSession(r.Context(), row.ID)
	if err != nil {
		s.log.Warn("ride group session unreadable", "err", err, "ride", store.UUIDString(row.ID))
	}
	earned, err := wallet.RideEarned(r.Context(), s.store.Queries, user.ID, row.ID,
		wallet.Batzen(watts, int(row.FtpWatts), group != nil && *group))
	if err != nil {
		s.log.Warn("ride batzen unreadable", "err", err, "ride", store.UUIDString(row.ID))
	}
	out.Batzen = earned
	if road, err := s.store.Queries.GetRideRoad(r.Context(), db.GetRideRoadParams{ID: row.ID, UserID: user.ID}); err != nil {
		s.log.Warn("ride road unreadable", "err", err, "ride", store.UUIDString(row.ID))
	} else {
		out.DistanceM = road.DistanceM
		if road.RideMode != nil {
			out.RideMode = *road.RideMode
		}
		if road.RouteID != "" {
			out.Road = &rideRoadJSON{RouteID: road.RouteID, Name: road.RouteName, GenName: road.GenName}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// blocksOf is the workout's blocks as the ride kept them (#4430). A ride saved
// before rides kept them has none, and an unreadable column costs the ride its
// blocks, not its page or its picture.
func (s *Service) blocksOf(id pgtype.UUID, raw []byte) []stats.Block {
	if raw == nil {
		return nil
	}
	var blocks []stats.Block
	if err := json.Unmarshal(raw, &blocks); err != nil {
		s.log.Warn("ride blocks unreadable", "err", err, "ride", store.UUIDString(id))
		return nil
	}
	return blocks
}

// normWatts falls back to the average for rides the ADR-0016 backfill has not
// reached — the same coalesce ListUserProgression does.
func normWatts(row db.GetRideRow) int {
	if row.NormWatts == nil {
		return int(row.AvgWatts)
	}
	return int(*row.NormWatts)
}

// handleDelete is the rider throwing one of their own rides away. Destructive
// and unrecoverable — the sample blob is not kept anywhere else — so the
// confirmation lives client-side and this just deletes once. The ride's medals
// go with it through medals.ride_id's on-delete-cascade; its XP does not go
// with it — DeleteRide writes the offsetting ledger row in the same statement,
// so the rider's level does not fall for using this button (#1452, ADR-0047).
func (s *Service) handleDelete(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That is not a ride id.")
		return
	}
	n, err := s.store.Queries.DeleteRide(r.Context(), db.DeleteRideParams{ID: id, UserID: user.ID})
	if err != nil {
		httpx.Fail(w, s.log, "ride delete failed", err, "The ride could not be deleted. It is still there — try again.")
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That ride is not one of yours.")
		return
	}
	s.log.Info("ride deleted", "ride", store.UUIDString(id))
	w.WriteHeader(http.StatusNoContent)
}

// exportFilename names the download by the day and the workout (#1549): five
// files named by uuid were five files a rider could not tell apart. startedAt
// is in the rider's zone, so the day is theirs (#2063).
func exportFilename(startedAt time.Time, workout string) string {
	return fmt.Sprintf("wattroom-%s-%s.fit", startedAt.Format(time.DateOnly), workoutSlug(workout))
}

// workoutSlug is the readable half of that name, shared with the ride card.
func workoutSlug(workout string) string {
	var slug []rune
	dash := true
	for _, r := range strings.ToLower(workout) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			slug = append(slug, r)
			dash = false
		} else if !dash {
			slug = append(slug, '-')
			dash = true
		}
		if len(slug) >= 40 {
			break
		}
	}
	name := strings.Trim(string(slug), "-")
	if name == "" {
		name = "ride"
	}
	return name
}
