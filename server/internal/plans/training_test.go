package plans

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func ride(day, id string) string {
	return fmt.Sprintf(`{"day":%q,"libraryId":%q,"name":"Sweet Spot 2×20","minutes":65}`, day, id)
}

func follow(rides ...string) string {
	return `{"plan":"raise-your-ftp","startDay":"2026-11-16","endDay":"2026-11-29","rides":[` + strings.Join(rides, ",") + `]}`
}

// read is the whole answer of one rider's plan: its days and the training plan.
func (f fixture) read(t *testing.T, user string) (rides []map[string]any, training map[string]any) {
	t.Helper()
	code, body := f.call(t, user, "GET", "/api/plan?from=2026-11-01&to=2027-01-31", "")
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, body)
	}
	list, _ := body["plans"].([]any)
	for _, p := range list {
		row, _ := p.(map[string]any)
		rides = append(rides, row)
	}
	training, _ = body["training"].(map[string]any)
	return rides, training
}

// A plan lands whole, names library workouts without a shelf copy, belongs to
// its rider alone, and stopping it keeps the days already past.
func TestFollowAndStopATrainingPlan(t *testing.T) {
	f := setup(t)
	code, made := f.call(t, "alice", "POST", "/api/plan/training",
		follow(ride("2026-11-17", "sweet-spot-2x20"), ride("2026-11-19", "vo2-5x3"), ride("2026-11-24", "endurance-90")))
	if code != http.StatusCreated {
		t.Fatalf("follow: %d %v", code, made)
	}
	id, _ := made["id"].(string)
	rides, training := f.read(t, "alice")
	if len(rides) != 3 || rides[0]["libraryId"] != "sweet-spot-2x20" || rides[0]["workoutName"] != "Sweet Spot 2×20" ||
		rides[0]["minutes"] != 65.0 || rides[0]["trainingId"] != id || rides[0]["workoutId"] != nil {
		t.Fatalf("alice's rides: %v", rides)
	}
	if training["plan"] != "raise-your-ftp" || training["startDay"] != "2026-11-16" || training["endDay"] != "2026-11-29" || training["ftp"] != 200.0 {
		t.Fatalf("alice's plan: %v", training)
	}
	if rides, training := f.read(t, "bob"); len(rides) != 0 || training != nil {
		t.Fatalf("bob sees alice's plan: %v %v", rides, training)
	}

	// One at a time, and nothing of the second one lands.
	if code, body := f.call(t, "alice", "POST", "/api/plan/training", follow(ride("2026-11-20", "vo2-5x3"))); code != http.StatusConflict {
		t.Fatalf("a second plan: %d %v", code, body)
	}
	if code, _ := f.call(t, "bob", "DELETE", "/api/plan/training/"+id+"?from=2026-11-16", ""); code != http.StatusNotFound {
		t.Fatalf("bob stops alice's plan: %d", code)
	}
	if rides, _ := f.read(t, "alice"); len(rides) != 3 {
		t.Fatalf("after two refusals alice has %d rides, want 3", len(rides))
	}

	if code, body := f.call(t, "alice", "DELETE", "/api/plan/training/"+id+"?from=2026-11-19", ""); code != http.StatusNoContent {
		t.Fatalf("stop: %d %v", code, body)
	}
	rides, training = f.read(t, "alice")
	if training != nil || len(rides) != 1 || rides[0]["day"] != "2026-11-17" || rides[0]["trainingId"] != nil {
		t.Fatalf("after stopping: %v %v", training, rides)
	}
	if code, body := f.call(t, "alice", "POST", "/api/plan/training", follow(ride("2026-11-20", "vo2-5x3"))); code != http.StatusCreated {
		t.Fatalf("a new plan after stopping: %d %v", code, body)
	}
}

// An undo and a swap put a library workout back into the plan; another
// rider's plan is never joined.
func TestALibraryWorkoutOnADay(t *testing.T) {
	f := setup(t)
	_, made := f.call(t, "alice", "POST", "/api/plan/training", follow(ride("2026-11-17", "vo2-5x3")))
	id, _ := made["id"].(string)
	body := `{"day":"2026-11-18","libraryId":"easy-20","name":"Easy 20","minutes":20,"trainingId":"` + id + `"}`
	for _, user := range []string{"alice", "bob"} {
		if code, out := f.call(t, user, "POST", "/api/plan", body); code != http.StatusCreated {
			t.Fatalf("%s: %d %v", user, code, out)
		}
	}
	if rides, _ := f.read(t, "alice"); len(rides) != 2 || rides[1]["trainingId"] != id {
		t.Fatalf("alice's undo is not in her plan: %v", rides)
	}
	if rides, _ := f.read(t, "bob"); len(rides) != 1 || rides[0]["trainingId"] != nil {
		t.Fatalf("bob's ride joined alice's plan: %v", rides)
	}
}

func TestTrainingPlanRefusals(t *testing.T) {
	f := setup(t)
	many := make([]string, 0, maxUpcoming)
	for range maxUpcoming {
		many = append(many, ride("2026-11-20", "easy-20"))
	}
	for _, tc := range []struct {
		name, path, body string
		want             int
		field            string
	}{
		{"no rides", "/api/plan/training", follow(), http.StatusBadRequest, "rides"},
		{"a day past its last", "/api/plan/training", follow(ride("2026-11-30", "easy-20")), http.StatusBadRequest, "rides"},
		{"not a workout's id", "/api/plan/training", follow(ride("2026-11-17", "Easy 20!")), http.StatusBadRequest, "libraryId"},
		{"a name too long", "/api/plan", `{"day":"2026-11-17","libraryId":"easy-20","name":"` + strings.Repeat("ä", 81) + `","minutes":20}`, http.StatusBadRequest, "name"},
		{"no minutes", "/api/plan", `{"day":"2026-11-17","libraryId":"easy-20","name":"Easy 20"}`, http.StatusBadRequest, "minutes"},
		{"past three months", "/api/plan/training", `{"plan":"x","startDay":"2026-11-16","endDay":"2027-03-16","rides":[` + ride("2026-11-17", "easy-20") + `]}`, http.StatusBadRequest, "day"},
		{"more than a plan holds", "/api/plan/training", follow(append(many, ride("2026-11-21", "easy-20"))...), http.StatusBadRequest, "rides"},
	} {
		code, body := f.call(t, "alice", "POST", tc.path, tc.body)
		if code != tc.want || body["field"] != tc.field {
			t.Errorf("%s: %d %v, want %d on %q", tc.name, code, body, tc.want, tc.field)
		}
	}
	// One ride already planned leaves no room for a hundred.
	if code, body := f.call(t, "alice", "POST", "/api/plan", ride("2026-11-20", "easy-20")); code != http.StatusCreated {
		t.Fatalf("one ride: %d %v", code, body)
	}
	if code, body := f.call(t, "alice", "POST", "/api/plan/training", follow(many...)); code != http.StatusTooManyRequests {
		t.Errorf("a hundred on top of one: %d %v", code, body)
	}
	if rides, training := f.read(t, "alice"); len(rides) != 1 || training != nil {
		t.Errorf("a refused plan left something: %d rides, %v", len(rides), training)
	}
}
