package rides

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/natrontech/wattroom/server/internal/store"
)

// A ride's page draws the trace over the workout's blocks (#4430), so the
// owner's read carries them in watts, and each second's place on the workout's
// clock: through a pause the seconds ridden and the workout's own come apart.
func TestARidesPageCarriesItsBlocksAndItsClock(t *testing.T) {
	h := setup(t)
	samples := make([]string, 0, 130)
	for second := range 120 {
		samples = append(samples, fmt.Sprintf(`{"watts":200,"cadence":90,"hr":140,"clock":%d}`, second))
		if second == 30 { // ten seconds off the bike: the clock holds
			for range 10 {
				samples = append(samples, `{"watts":0,"cadence":0,"hr":130,"clock":30,"released":true}`)
			}
		}
	}
	workout := `{"name":"Openers","steps":[{"type":"warmup","seconds":60,"from":0.4,"to":0.6},` +
		`{"type":"sprint","seconds":10},{"type":"steady","seconds":60,"target":0.8}]}`
	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", fmt.Sprintf(
		`{"workoutName":"Openers","workoutJson":%q,"startedAt":%q,"samples":[%s]}`,
		workout, nextStart().Format(time.RFC3339), strings.Join(samples, ",")))
	if status != http.StatusCreated {
		t.Fatalf("save: %d %v", status, got)
	}
	id, _ := got["id"].(string)
	_, detail := call(t, h.mux, "alice", http.MethodGet, "/api/rides/"+id, "")

	// At the 250 W the ride was scored on; the sprint asks for no watts.
	want := []map[string]float64{{"s": 0, "n": 60, "f": 100, "t": 150}, {"s": 60, "n": 10, "f": 0, "t": 0}, {"s": 70, "n": 60, "f": 200, "t": 200}}
	blocks, _ := detail["blocks"].([]any)
	if len(blocks) != len(want) {
		t.Fatalf("blocks = %v, want %v", detail["blocks"], want)
	}
	for i := range want {
		block, _ := blocks[i].(map[string]any)
		for key, value := range want[i] {
			if block[key] != value {
				t.Errorf("block %d reads %v, want %v", i, block, want[i])
				break
			}
		}
	}
	read, _ := detail["samples"].([]any)
	if len(read) != 130 {
		t.Fatalf("samples = %d, want 130", len(read))
	}
	for at, clock := range map[int]float64{30: 30, 40: 30, 41: 31, 129: 119} {
		if sample, _ := read[at].(map[string]any); sample["clock"] != clock {
			t.Errorf("sample %d is at workout second %v, want %v", at, sample["clock"], clock)
		}
	}

	// A ride saved before rides kept their blocks has none, and still opens;
	// so does one whose column does not read.
	rideID, err := store.ParseUUID(id)
	if err != nil {
		t.Fatal(err)
	}
	for _, column := range []any{nil, `{"not":"a list"}`} {
		if _, err := h.store.Pool.Exec(t.Context(), "update rides set blocks = $1 where id = $2", column, rideID); err != nil {
			t.Fatal(err)
		}
		status, detail = call(t, h.mux, "alice", http.MethodGet, "/api/rides/"+id, "")
		if _, has := detail["blocks"]; status != http.StatusOK || has {
			t.Errorf("blocks column %v: %d with blocks %v, want the page without them", column, status, detail["blocks"])
		}
	}
}

// The rides list draws each ride as its workout's shape, so the account's own
// list carries the blocks; a coach's token reads the list without them.
func TestTheListCarriesEachRidesBlocks(t *testing.T) {
	h := setup(t)
	h.save(t, "alice", 120, 200)
	status, got := call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
	rides, _ := got["rides"].([]any)
	if status != http.StatusOK || len(rides) != 1 {
		t.Fatalf("list: %d %v", status, got)
	}
	ride, _ := rides[0].(map[string]any)
	blocks, _ := ride["blocks"].([]any)
	if len(blocks) != 1 {
		t.Fatalf("blocks = %v, want the workout's one", ride["blocks"])
	}
	if block, _ := blocks[0].(map[string]any); block["n"] != 120.0 || block["f"] != 200.0 {
		t.Errorf("block = %v, want 120 s at 200 W", block)
	}
	if _, body := rawGet(t, h, "/api/rides", true); strings.Contains(body, `"blocks"`) {
		t.Errorf("a bearer's list carries the blocks: %s", body)
	}
}
