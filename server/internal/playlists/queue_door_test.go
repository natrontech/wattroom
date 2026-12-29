package playlists

import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// The queue door is the voice channel's gate (#2439, ADR-0058), not a
// hand-written copy of it. Delegation is exactly the change that can loosen a
// gate without any test noticing, so every refusal the room's door made is
// asserted here against the channel's — including the crew ban, the level
// four hand-written joins forgot in #1109 and #1114. A channel the caller
// may not enter is a 404 like one that is not there: a private channel's
// existence is part of what its gate keeps.
func TestTheQueueDoorStillRefusesEveryoneItDidBefore(t *testing.T) {
	h := setup(t)
	c := h.crew(t, "alice")
	mine := h.track(t, "alice", "One")
	body := `{"trackIds":["` + mine + `"]}`
	queue := func(who, channel string) int {
		t.Helper()
		code, _ := h.call(t, who, http.MethodPost, "/api/channels/"+channel+"/queue", body)
		return code
	}

	if code := queue("alice", c.voice()); code != http.StatusOK {
		t.Fatalf("the crew's own owner was refused: %d — the rest proves nothing", code)
	}
	if code := queue("", c.voice()); code != http.StatusUnauthorized {
		t.Errorf("anonymous: %d, want 401", code)
	}
	if code := queue("bob", c.voice()); code != http.StatusNotFound {
		t.Errorf("not in the crew: %d, want 404", code)
	}
	if code := queue("alice", "00000000-0000-0000-0000-000000000000"); code != http.StatusNotFound {
		t.Errorf("unknown channel: %d, want 404", code)
	}

	// A member the private channel does not name — the successor of a rider
	// the room never let in.
	if err := h.store.Queries.JoinCrew(t.Context(), db.JoinCrewParams{CrewID: c.id, UserID: h.users["bob"].ID}); err != nil {
		t.Fatalf("join: %v", err)
	}
	if code := queue("bob", c.voice()); code != http.StatusNotFound {
		t.Errorf("a member not named into the private channel: %d, want 404", code)
	}

	// The level above: carol is named into the channel and banned by its crew.
	h.join(t, c, "carol", "member")
	if code := queue("carol", c.voice()); code != http.StatusOK {
		t.Fatalf("a named member was refused: %d — the crew ban below proves nothing", code)
	}
	if err := h.store.Queries.SetCrewRole(t.Context(), db.SetCrewRoleParams{
		CrewID: c.id, UserID: h.users["carol"].ID, Role: "banned",
	}); err != nil {
		t.Fatalf("crew ban: %v", err)
	}
	if code := queue("carol", c.voice()); code != http.StatusNotFound {
		t.Errorf("banned by the crew: %d, want 404", code)
	}
}

// A playlist at its ceiling answers like every other ceiling (#2244): 429
// rate_limited, naming the number and the way out. It used to be a 400
// validation_error, which blamed the track being added for a state problem —
// and SPEC:79-81 pins both the status and the wording.
func TestAFullPlaylistRefusesLikeACeiling(t *testing.T) {
	h := setup(t)
	base := "/api/crews/" + store.UUIDString(h.crew(t, "alice").id) + "/playlists"
	code, body := h.call(t, "alice", http.MethodPost, base, `{"name":"Full"}`)
	if code != http.StatusCreated {
		t.Fatalf("create playlist: %d %v", code, body)
	}
	id, _ := body["id"].(string)
	pid, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("playlist id %q: %v", id, err)
	}
	h.fill(t, pid)

	code, body = h.call(t, "alice", http.MethodPost, base+"/"+id+"/tracks", videoTrack)
	if code != http.StatusTooManyRequests {
		t.Fatalf("adding to a full playlist: %d %v, want 429", code, body)
	}
	if body["error"] != "rate_limited" {
		t.Errorf("code %v, want rate_limited", body["error"])
	}
	msg, _ := body["message"].(string)
	if !strings.Contains(msg, "300") || !strings.Contains(msg, "Remove") {
		t.Errorf("the refusal names neither the number nor the way out: %q", msg)
	}
}

// fill puts maxSavedTracks videos into a playlist, titled "0", "1", "2"…, and
// returns their ids.
func (h *harness) fill(t *testing.T, playlist pgtype.UUID) []string {
	t.Helper()
	ids := make([]string, 0, maxSavedTracks)
	for i := range int32(maxSavedTracks) {
		row, err := h.store.Queries.InsertPlaylistTrack(t.Context(), db.InsertPlaylistTrackParams{
			PlaylistID: playlist, Position: i, VideoID: "dQw4w9WgXcQ", Title: strconv.Itoa(int(i)), Tracks: []byte("[]"),
		})
		if err != nil {
			t.Fatalf("seed track %d: %v", i, err)
		}
		ids = append(ids, store.UUIDString(row.ID))
	}
	return ids
}

// A track taken out of a full playlist leaves room for another, which is what
// the refusal promises and what the undo of that removal needs.
func TestARemovedTrackMakesRoomInAFullPlaylist(t *testing.T) {
	h := setup(t)
	_, body := h.call(t, "alice", http.MethodPost, "/api/playlists", `{"name":"Full"}`)
	id, _ := body["id"].(string)
	pid, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("playlist id %q: %v", id, err)
	}
	second := h.fill(t, pid)[1]
	tracks := "/api/playlists/" + id + "/tracks"
	if code, body := h.call(t, "alice", http.MethodDelete, tracks+"/"+second, ""); code != http.StatusNoContent {
		t.Fatalf("remove the second track: %d %v", code, body)
	}
	if code, body := h.call(t, "alice", http.MethodPost, tracks, videoTrack); code != http.StatusCreated {
		t.Fatalf("add after a removal: %d %v, want 201", code, body)
	}
	rows, err := h.store.Queries.ListPlaylistTracks(t.Context(), pid)
	if err != nil || len(rows) != maxSavedTracks {
		t.Fatalf("%d tracks, err %v; want %d", len(rows), err, maxSavedTracks)
	}
	if rows[0].Title != "0" || rows[1].Title != "2" || rows[maxSavedTracks-2].Title != "299" {
		t.Errorf("the order moved: %q, %q … %q", rows[0].Title, rows[1].Title, rows[maxSavedTracks-2].Title)
	}
}

// An MP3 deleted from the library leaves its playlists by the cascade, past
// every handler here, and makes room all the same (#4826).
func TestADeletedLibraryTrackMakesRoomInAFullPlaylist(t *testing.T) {
	h := setup(t)
	_, body := h.call(t, "alice", http.MethodPost, "/api/playlists", `{"name":"Full"}`)
	id, _ := body["id"].(string)
	pid, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("playlist id %q: %v", id, err)
	}
	mp3 := h.track(t, "alice", "Sandstorm")
	second := h.fill(t, pid)[1]
	if _, err := h.store.Pool.Exec(t.Context(), "update playlist_tracks set track_id = $1, video_id = '' where id = $2", mp3, second); err != nil {
		t.Fatalf("make the second entry an MP3: %v", err)
	}
	tracks := "/api/playlists/" + id + "/tracks"
	if code, body := h.call(t, "alice", http.MethodPost, tracks, videoTrack); code != http.StatusTooManyRequests {
		t.Fatalf("add to a full playlist: %d %v, want 429", code, body)
	}
	if _, err := h.store.Pool.Exec(t.Context(), "delete from tracks where id = $1", mp3); err != nil {
		t.Fatalf("delete the MP3: %v", err)
	}
	code, added := h.call(t, "alice", http.MethodPost, tracks, videoTrack)
	if code != http.StatusCreated {
		t.Fatalf("add after the MP3 went: %d %v, want 201", code, added)
	}
	rows, err := h.store.Queries.ListPlaylistTracks(t.Context(), pid)
	if err != nil || len(rows) != maxSavedTracks {
		t.Fatalf("%d tracks, err %v; want %d", len(rows), err, maxSavedTracks)
	}
	if store.UUIDString(rows[maxSavedTracks-1].ID) != added["id"] {
		t.Errorf("the new track is not last")
	}
	if code, body := h.call(t, "alice", http.MethodPost, tracks, videoTrack); code != http.StatusTooManyRequests {
		t.Errorf("add once it is full again: %d %v, want 429", code, body)
	}
}

// Riders clearing out one playlist together do not get in each other's way.
func TestTracksRemovedAtTheSameTime(t *testing.T) {
	h := setup(t)
	_, body := h.call(t, "alice", http.MethodPost, "/api/playlists", `{"name":"Busy"}`)
	id, _ := body["id"].(string)
	tracks := "/api/playlists/" + id + "/tracks"
	var ids []string
	for range 24 {
		_, added := h.call(t, "alice", http.MethodPost, tracks, videoTrack)
		track, _ := added["id"].(string)
		ids = append(ids, track)
	}
	var wg sync.WaitGroup
	for _, track := range ids {
		wg.Go(func() {
			if code, body := h.call(t, "alice", http.MethodDelete, tracks+"/"+track, ""); code != http.StatusNoContent {
				t.Errorf("remove: %d %v", code, body)
			}
		})
	}
	wg.Wait()
}
