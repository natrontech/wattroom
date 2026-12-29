package playlists

import (
	"net/http"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
)

// A pasted YouTube playlist is saved whole, as one entry (ADR-0045): the shelf
// counts it once, the playlist shows every video in it, and queueing it sends
// the deck the same add the paste would have.
func TestPlaylistHoldsAYouTubePlaylist(t *testing.T) {
	h := setup(t)
	c := h.crew(t, "alice")
	base := "/api/crews/" + store.UUIDString(c.id) + "/playlists"
	_, body := h.call(t, "alice", http.MethodPost, base, `{"name":"Long ride"}`)
	id, _ := body["id"].(string)

	const set = `{"action":"add","playlistId":"PLabc_123-x","playlistTitle":"Climbs","tracks":[` +
		`{"videoId":"dQw4w9WgXcQ","title":"One"},{"videoId":"9bZkp7q19f0","title":"Two"}]}`
	// A title as long as the deck shows one, sent longer than that.
	long := strings.Repeat("o", 200)
	want := protocol.JukeboxCommand{
		Action: "add", VideoID: "dQw4w9WgXcQ", Title: "One",
		PlaylistID: "PLabc_123-x", PlaylistTitle: "Climbs",
		Tracks: []protocol.JukeboxTrack{{VideoID: "dQw4w9WgXcQ", Title: "One"}, {VideoID: "9bZkp7q19f0", Title: long}},
	}
	status, saved := h.call(t, "alice", http.MethodPost, base+"/"+id+"/tracks", strings.Replace(set, "Two", long+"o", 1))
	if status != http.StatusCreated {
		t.Fatalf("save the set: %d %v", status, saved)
	}
	// One video the deck cannot play refuses the set, as a live paste does.
	bad := strings.Replace(set, "9bZkp7q19f0", "gone", 1)
	if status, body := h.call(t, "alice", http.MethodPost, base+"/"+id+"/tracks", bad); status != http.StatusBadRequest {
		t.Errorf("a set with an unplayable video: %d %v, want 400", status, body)
	}

	_, body = h.call(t, "alice", http.MethodGet, base, "")
	shelf, _ := body["playlists"].([]any)
	if len(shelf) != 1 {
		t.Fatalf("the crew's shelf: %v", body)
	}
	if row, _ := shelf[0].(map[string]any); row["id"] != id || row["name"] != "Long ride" || row["trackCount"] != float64(1) {
		t.Errorf("the playlist on the shelf: %v", row)
	}

	_, body = h.call(t, "alice", http.MethodGet, base+"/"+id, "")
	rows, _ := body["tracks"].([]any)
	if len(rows) != 1 || !reflect.DeepEqual(rows[0], any(saved)) {
		t.Fatalf("read back %v, saved %v", rows, saved)
	}
	videos, _ := saved["tracks"].([]any)
	if saved["playlistId"] != "PLabc_123-x" || saved["playlistTitle"] != "Climbs" || len(videos) != 2 {
		t.Errorf("the saved entry: %v", saved)
	}

	status, body = h.call(t, "alice", http.MethodPost, "/api/channels/"+c.voice()+"/playlists/"+id+"/queue", "")
	if status != http.StatusOK || !reflect.DeepEqual(h.live.tracks, []protocol.JukeboxCommand{want}) {
		t.Errorf("queued %d %v: %+v, want %+v", status, body, h.live.tracks, want)
	}
}

// Every member may add to a crew's playlist, so two save at the same moment:
// both tracks land, each at a place of its own.
func TestTracksAddedAtTheSameTime(t *testing.T) {
	h := setup(t)
	_, body := h.call(t, "alice", http.MethodPost, "/api/playlists", `{"name":"Busy"}`)
	id, _ := body["id"].(string)
	var wg sync.WaitGroup
	for range 24 {
		wg.Go(func() {
			if code, body := h.call(t, "alice", http.MethodPost, "/api/playlists/"+id+"/tracks", videoTrack); code != http.StatusCreated {
				t.Errorf("add: %d %v", code, body)
			}
		})
	}
	wg.Wait()
	pid, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("playlist id %q: %v", id, err)
	}
	rows, err := h.store.Queries.ListPlaylistTracks(t.Context(), pid)
	if err != nil || len(rows) != 24 {
		t.Fatalf("%d tracks, err %v; want 24", len(rows), err)
	}
	for i, row := range rows {
		if int(row.Position) != i {
			t.Errorf("track %d stands at %d", i, row.Position)
		}
	}
}
