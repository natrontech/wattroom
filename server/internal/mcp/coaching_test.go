package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/testx"
)

// Every write tool refuses a connection that only reads, before it reads its
// arguments: no write is reachable by a token the rider did not let plan.
func TestEveryWriteRefusesAReader(t *testing.T) {
	mux, _, _ := setup(t)
	for _, tool := range tools {
		if !tool.write {
			continue
		}
		if tool.Annotations.ReadOnly {
			t.Errorf("%s writes and says it only reads", tool.Name)
		}
		for _, token := range []string{"wrt_ok", "wra_read"} {
			if _, e := planCall(t, mux, token, tool.Name, `{}`); !strings.Contains(e, "only reads") {
				t.Errorf("%s with %s: %q, want a refusal saying it only reads", tool.Name, token, e)
			}
		}
	}
}

func inDays(offset int) string { return time.Now().UTC().AddDate(0, 0, offset).Format(time.DateOnly) }

func stranger(t *testing.T, st *store.Store) db.User {
	t.Helper()
	u, err := st.Queries.CreateUser(t.Context(), db.CreateUserParams{DisplayName: "bob", FtpWatts: 200, WeightKg: 70})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = st.Pool.Exec(context.Background(), "delete from users where id = $1", u.ID) })
	return u
}

// A coach reads the shelf, saves and changes a workout, and deletes it, each
// answer enough to undo it. What it saves is marked with its name.
func TestACoachKeepsTheShelf(t *testing.T) {
	mux, st, user := setup(t)
	saved, e := planCall(t, mux, "wra_plan", "create_workout", `{"workout":`+sweetSpot+`}`)
	if e != "" {
		t.Fatalf("create_workout: %v", e)
	}
	id := fmt.Sprint(saved["id"])

	shelf, e := planCall(t, mux, "wra_plan", "list_workouts", `{}`)
	list, _ := shelf["workouts"].([]any)
	if e != "" || len(list) != 1 {
		t.Fatalf("list_workouts: %v %v", shelf, e)
	}
	if first, _ := list[0].(map[string]any); first["id"] != id || first["minutes"] != float64(60) || first["coach"] != "Claude" {
		t.Errorf("list_workouts entry: %v, want 60 minutes from Claude", first)
	}

	one, e := planCall(t, mux, "wra_plan", "get_workout", `{"workoutId":"`+id+`"}`)
	if steps, _ := one["workout"].(map[string]any)["steps"].([]any); e != "" || len(steps) != 2 {
		t.Fatalf("get_workout: %v %v", one, e)
	}

	easier := strings.Replace(sweetSpot, `"2x20 Sweet Spot"`, `"2x20 Tempo"`, 1)
	easier = strings.Replace(easier, `"target":0.9`, `"target":0.8`, 1)
	changed, e := planCall(t, mux, "wra_plan", "update_workout", `{"workoutId":"`+id+`","workout":`+easier+`}`)
	if prev, _ := changed["previous"].(map[string]any); e != "" || changed["name"] != "2x20 Tempo" || prev["name"] != "2x20 Sweet Spot" {
		t.Fatalf("update_workout: %v %v, want the old workout back as previous", changed, e)
	}
	row, err := st.Queries.GetOwnWorkout(t.Context(), db.GetOwnWorkoutParams{ID: mustID(t, id), OwnerID: user.ID})
	if err != nil || row.Name != "2x20 Tempo" || row.Coach == nil || *row.Coach != "Claude" {
		t.Fatalf("the shelf holds %+v (%v), want the change, marked Claude's", row, err)
	}

	if _, e := planCall(t, mux, "wra_plan", "plan_workout", `{"workoutId":"`+id+`","day":"`+inDays(2)+`"}`); e != "" {
		t.Fatalf("plan_workout: %v", e)
	}
	gone, e := planCall(t, mux, "wra_plan", "delete_workout", `{"workoutId":"`+id+`"}`)
	days, _ := gone["unplannedDays"].([]any)
	if back, _ := gone["workout"].(map[string]any); e != "" || back["name"] != "2x20 Tempo" || len(days) != 1 || days[0] != inDays(2) {
		t.Fatalf("delete_workout: %v %v, want the workout and the day it left", gone, e)
	}
	if n, err := st.Queries.CountUserWorkouts(t.Context(), user.ID); err != nil || n != 0 {
		t.Errorf("the shelf still holds %d (%v)", n, err)
	}

	// Someone else's workout is no workout at all, to read or to change.
	bob := stranger(t, st)
	theirs, err := st.Queries.CreateWorkout(t.Context(), db.CreateWorkoutParams{OwnerID: bob.ID, Name: "Bob's", Author: "bob", Definition: []byte(sweetSpot)})
	if err != nil {
		t.Fatal(err)
	}
	for _, tool := range []string{"get_workout", "delete_workout"} {
		if _, e := planCall(t, mux, "wra_plan", tool, `{"workoutId":"`+store.UUIDString(theirs.ID)+`"}`); !strings.Contains(e, "not on the rider's shelf") {
			t.Errorf("%s of someone else's: %q", tool, e)
		}
	}
	if _, e := planCall(t, mux, "wra_plan", "update_workout", `{"workoutId":"`+store.UUIDString(theirs.ID)+`","workout":`+sweetSpot+`}`); !strings.Contains(e, "not on the rider's shelf") {
		t.Errorf("update_workout of someone else's: %q", e)
	}
	if row, err := st.Queries.GetOwnWorkout(t.Context(), db.GetOwnWorkoutParams{ID: theirs.ID, OwnerID: bob.ID}); err != nil || row.Name != "Bob's" {
		t.Errorf("someone else's workout became %+v (%v)", row, err)
	}
}

func mustID(t *testing.T, raw string) pgtype.UUID {
	t.Helper()
	id, err := store.ParseUUID(raw)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

// A block is planned whole or not at all; a planned day moves and comes off,
// and the answer to unplanning is what puts it back.
func TestPlanBlockIsAllOrNothing(t *testing.T) {
	mux, st, _ := setup(t)
	saved, e := planCall(t, mux, "wra_plan", "create_workout", `{"workout":`+sweetSpot+`}`)
	if e != "" {
		t.Fatalf("create_workout: %v", e)
	}
	w := fmt.Sprint(saved["id"])
	entry := func(d string) string { return `{"workoutId":"` + w + `","day":"` + d + `"}` }

	_, e = planCall(t, mux, "wra_plan", "plan_block", `{"plans":[`+entry(inDays(1))+`,`+entry(inDays(3))+`,`+entry(time.Now().AddDate(1, 0, 0).Format(time.DateOnly))+`]}`)
	if !strings.Contains(e, "plans[2]") || !strings.Contains(e, "three months") || !strings.Contains(e, "Nothing was planned") {
		t.Fatalf("a block with a day a year out: %q", e)
	}
	got, _ := planCall(t, mux, "wra_plan", "get_schedule", `{}`)
	if left, _ := got["plan"].([]any); len(left) != 0 {
		t.Fatalf("a refused block left %v", got["plan"])
	}
	for _, args := range []string{`{"plans":[]}`, `{"days":[` + entry(inDays(1)) + `]}`} {
		if _, e := planCall(t, mux, "wra_plan", "plan_block", args); e == "" {
			t.Errorf("plan_block %s was not refused", args)
		}
	}

	block, e := planCall(t, mux, "wra_plan", "plan_block", `{"plans":[`+entry(inDays(1))+`,`+entry(inDays(3))+`,`+entry(inDays(5))+`]}`)
	planned, _ := block["planned"].([]any)
	if e != "" || len(planned) != 3 {
		t.Fatalf("plan_block: %v %v", block, e)
	}
	idOf := func(entry any) string {
		e, _ := entry.(map[string]any)
		return fmt.Sprint(e["id"])
	}
	first, last := idOf(planned[0]), idOf(planned[2])

	if moved, e := planCall(t, mux, "wra_plan", "move_planned_workout", `{"planId":"`+first+`","day":"`+inDays(2)+`"}`); e != "" || moved["day"] != inDays(2) || moved["was"] != inDays(1) {
		t.Fatalf("move_planned_workout: %v %v", moved, e)
	}
	off, e := planCall(t, mux, "wra_plan", "unplan_workout", `{"planId":"`+last+`"}`)
	if was, _ := off["unplanned"].(map[string]any); e != "" || was["day"] != inDays(5) || was["workoutId"] != w {
		t.Fatalf("unplan_workout: %v %v", off, e)
	}
	got, _ = planCall(t, mux, "wra_plan", "get_schedule", `{}`)
	own, _ := got["plan"].([]any)
	if len(own) != 2 {
		t.Fatalf("the plan holds %v, want two days", own)
	}
	for _, p := range own {
		if p, _ := p.(map[string]any); p["coach"] != "Claude" || p["day"] == inDays(1) {
			t.Errorf("planned day %v: want it moved off %s and marked Claude's", p, inDays(1))
		}
	}

	// Someone else's planned day is not the rider's to move or take off.
	bob := stranger(t, st)
	theirs, err := st.Queries.CreateWorkout(t.Context(), db.CreateWorkoutParams{OwnerID: bob.ID, Name: "Bob's", Author: "bob", Definition: []byte(sweetSpot)})
	if err != nil {
		t.Fatal(err)
	}
	plan, err := st.Queries.CreatePersonalPlan(t.Context(), db.CreatePersonalPlanParams{UserID: bob.ID, WorkoutID: theirs.ID, Day: pgtype.Date{Time: time.Now(), Valid: true}})
	if err != nil {
		t.Fatal(err)
	}
	if _, e := planCall(t, mux, "wra_plan", "unplan_workout", `{"planId":"`+store.UUIDString(plan)+`"}`); !strings.Contains(e, "does not exist") {
		t.Errorf("unplan_workout of someone else's: %q", e)
	}
	if _, e := planCall(t, mux, "wra_plan", "move_planned_workout", `{"planId":"`+store.UUIDString(plan)+`","day":"`+inDays(2)+`"}`); !strings.Contains(e, "does not exist") {
		t.Errorf("move_planned_workout of someone else's: %q", e)
	}
	if _, e := planCall(t, mux, "wra_plan", "unplan_workout", `{"planId":"../workouts"}`); !strings.Contains(e, "planId") {
		t.Errorf("a path for a plan id: %q", e)
	}
}

func newRoute(t *testing.T, st *store.Store, owner db.User, name string, lengthM, gainM int32) pgtype.UUID {
	t.Helper()
	r, err := st.Queries.CreateRoute(t.Context(), db.CreateRouteParams{
		OwnerID: owner.ID, Src: "gpx", Name: name, GenName: "Road", Road: []byte("x"), RoadHash: name,
		LengthM: lengthM, GainM: gainM, Climbs: []byte(`[]`), EleSource: "file",
	})
	if err != nil {
		t.Fatal(err)
	}
	return r.ID
}

// A coach asks for a distance and a climb; WattRoom picks the rider's
// closest route and plans it. Nothing the coach reads names the route: not
// the answer, not the shelf, not the plan (ADR-0063).
func TestPlanRouteRideHidesTheRoute(t *testing.T) {
	mux, st, user := setup(t)
	if _, e := planCall(t, mux, "wra_plan", "plan_route_ride", `{"day":"`+inDays(1)+`","km":40}`); !strings.Contains(e, "no routes") {
		t.Fatalf("no routes: %q", e)
	}
	flat := newRoute(t, st, user, testx.Corridor.Places[0], 41_200, 120)
	hilly := newRoute(t, st, user, testx.Corridor.Route, 52_940, 1312)

	var reads []string
	got, e := planCall(t, mux, "wra_plan", "plan_route_ride", `{"day":"`+inDays(1)+`","km":50,"gainM":1200}`)
	if e != "" || got["workout"] != "Route ride" || got["km"] != 52.9 || got["gainM"] != float64(1312) {
		t.Fatalf("plan_route_ride: %v %v, want the hilly route's numbers", got, e)
	}
	raw, _ := json.Marshal(got)
	reads = append(reads, string(raw))
	got, e = planCall(t, mux, "wra_plan", "plan_route_ride", `{"day":"`+inDays(2)+`","km":40}`)
	if e != "" || got["km"] != 41.2 {
		t.Fatalf("plan_route_ride 40 km: %v %v, want the flat route", got, e)
	}
	raw, _ = json.Marshal(got)
	reads = append(reads, string(raw))
	// A second plan of a route plans the workout it already has.
	if _, e := planCall(t, mux, "wra_plan", "plan_route_ride", `{"day":"`+inDays(3)+`","km":55}`); e != "" {
		t.Fatalf("plan_route_ride again: %v", e)
	}
	if n, err := st.Queries.CountUserWorkouts(t.Context(), user.ID); err != nil || n != 2 {
		t.Errorf("the shelf holds %d (%v), want one workout per route", n, err)
	}

	shelf, _ := planCall(t, mux, "wra_plan", "list_workouts", `{}`)
	sched, _ := planCall(t, mux, "wra_plan", "get_schedule", `{}`)
	for _, payload := range []map[string]any{shelf, sched} {
		raw, _ := json.Marshal(payload)
		reads = append(reads, string(raw))
	}
	list, _ := shelf["workouts"].([]any)
	for _, entry := range list {
		w, _ := entry.(map[string]any)
		id := fmt.Sprint(w["id"])
		one, e := planCall(t, mux, "wra_plan", "get_workout", `{"workoutId":"`+id+`"}`)
		if e != "" || one["name"] != "Route ride" || one["workout"] != nil || one["km"] == nil {
			t.Errorf("get_workout of a route ride: %v %v", one, e)
		}
		raw, _ := json.Marshal(one)
		reads = append(reads, string(raw))
		if _, e := planCall(t, mux, "wra_plan", "update_workout", `{"workoutId":"`+id+`","workout":`+sweetSpot+`}`); !strings.Contains(e, "changed in WattRoom") {
			t.Errorf("update_workout of a route ride: %q", e)
		}
	}
	for _, read := range reads {
		if leak := testx.Leak(read); leak != "" {
			t.Errorf("a coach read %q: %s", leak, read)
		}
		for id, name := range map[pgtype.UUID]string{flat: testx.Corridor.Places[0], hilly: testx.Corridor.Route} {
			if strings.Contains(read, store.UUIDString(id)) || strings.Contains(read, name) {
				t.Errorf("a coach read a route's id or name: %s", read)
			}
		}
	}
	if !strings.Contains(reads[2], `"name":"Route ride"`) || !strings.Contains(reads[3], `"workoutName":"Route ride"`) {
		t.Errorf("the shelf and the plan should read Route ride: %s / %s", reads[2], reads[3])
	}
}

// A coach moves and cancels the crew sessions the rider planned, and leaves
// everyone else's alone, even in a crew the rider owns.
func TestACoachRearrangesOnlyTheRidersOwnSessions(t *testing.T) {
	mux, st, user := setup(t)
	bob := stranger(t, st)
	crew := testx.Crew(t, st, "Tuesday crew", user.ID, bob.ID)
	at := time.Now().Add(48 * time.Hour).Truncate(time.Second)
	plan, e := planCall(t, mux, "wra_plan", "schedule_workout",
		`{"crewId":"`+store.UUIDString(crew)+`","workout":`+sweetSpot+`,"startsAt":"`+at.Format(time.RFC3339)+`"}`)
	if e != "" {
		t.Fatalf("schedule_workout: %v", e)
	}
	theirs, err := st.Queries.CreateCrewPlan(t.Context(), db.CreateCrewPlanParams{
		CrewID: crew, WorkoutName: "Bob's ride", WorkoutJson: []byte(sweetSpot),
		StartsAt: pgtype.Timestamptz{Time: at.Add(time.Hour), Valid: true}, CreatedBy: bob.ID,
	})
	if err != nil {
		t.Fatal(err)
	}

	got, _ := planCall(t, mux, "wra_plan", "get_schedule", `{}`)
	sessions, _ := got["sessions"].([]any)
	mine := map[any]any{}
	for _, s := range sessions {
		s, _ := s.(map[string]any)
		mine[s["id"]] = s["mine"]
	}
	if mine[plan["id"]] != true || mine[store.UUIDString(theirs.ID)] != false {
		t.Errorf("get_schedule mine: %v", mine)
	}

	ids := func(session string) string {
		return `"crewId":"` + store.UUIDString(crew) + `","sessionId":"` + session + `"`
	}
	later := at.Add(2 * time.Hour).Format(time.RFC3339)
	for _, tool := range []string{"move_crew_session", "cancel_crew_session"} {
		args := `{` + ids(store.UUIDString(theirs.ID)) + `}`
		if tool == "move_crew_session" {
			args = `{` + ids(store.UUIDString(theirs.ID)) + `,"startsAt":"` + later + `"}`
		}
		if _, e := planCall(t, mux, "wra_plan", tool, args); !strings.Contains(e, "did not plan") {
			t.Errorf("%s of bob's session: %q", tool, e)
		}
	}

	moved, e := planCall(t, mux, "wra_plan", "move_crew_session", `{`+ids(fmt.Sprint(plan["id"]))+`,"startsAt":"`+later+`"}`)
	was, _ := time.Parse(time.RFC3339, fmt.Sprint(moved["was"]))
	if e != "" || !was.Equal(at) {
		t.Fatalf("move_crew_session: %v %v", moved, e)
	}
	row, err := st.Queries.GetCrewPlan(t.Context(), db.GetCrewPlanParams{ID: mustID(t, fmt.Sprint(plan["id"])), CrewID: crew, Viewer: user.ID})
	if want, _ := time.Parse(time.RFC3339, later); err != nil || !row.StartsAt.Time.Equal(want) {
		t.Fatalf("the session starts %v (%v), want %s", row.StartsAt.Time, err, later)
	}
	if gone, e := planCall(t, mux, "wra_plan", "cancel_crew_session", `{`+ids(fmt.Sprint(plan["id"]))+`}`); e != "" || gone["cancelled"] != plan["id"] {
		t.Fatalf("cancel_crew_session: %v %v", gone, e)
	}
	if n, err := st.Queries.CountCrewUpcoming(t.Context(), crew); err != nil || n != 1 {
		t.Errorf("the crew has %d sessions (%v), want bob's alone", n, err)
	}
}

// A workout outlives its route, and still says nothing of it: no numbers are
// left to stand for the road, so it is a route ride and no more.
func TestARouteRideOutlivesItsRouteUnnamed(t *testing.T) {
	mux, st, user := setup(t)
	route := newRoute(t, st, user, testx.Corridor.Route, 41_200, 120)
	planned, e := planCall(t, mux, "wra_plan", "plan_route_ride", `{"day":"`+inDays(1)+`","km":40}`)
	if e != "" {
		t.Fatalf("plan_route_ride: %v", e)
	}
	if _, err := st.Pool.Exec(t.Context(), "delete from routes where id = $1", route); err != nil {
		t.Fatal(err)
	}
	id := fmt.Sprint(planned["workoutId"])
	for _, call := range [][2]string{
		{"list_workouts", `{}`}, {"get_schedule", `{}`},
		{"get_workout", `{"workoutId":"` + id + `"}`}, {"delete_workout", `{"workoutId":"` + id + `"}`},
	} {
		got, e := planCall(t, mux, "wra_plan", call[0], call[1])
		raw, _ := json.Marshal(got)
		read := string(raw)
		if e != "" || !strings.Contains(read, `"Route ride"`) {
			t.Errorf("%s: %s %v, want a Route ride", call[0], read, e)
		}
		if strings.Contains(read, store.UUIDString(route)) || testx.Leak(read) != "" {
			t.Errorf("%s names the route: %s", call[0], read)
		}
	}
}

// A refused day leaves the shelf as it was: no workout nobody planned.
func TestARefusedRouteRideLeavesNoWorkout(t *testing.T) {
	mux, st, user := setup(t)
	newRoute(t, st, user, testx.Corridor.Route, 41_200, 120)
	shelf := func() int64 {
		n, err := st.Queries.CountUserWorkouts(t.Context(), user.ID)
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	refused := `{"day":"` + inDays(-30) + `","km":40}`
	if _, e := planCall(t, mux, "wra_plan", "plan_route_ride", refused); e == "" || shelf() != 0 {
		t.Errorf("a refused day: %q, and the shelf holds %d", e, shelf())
	}
	// One that was there before the call stays.
	if _, e := planCall(t, mux, "wra_plan", "plan_route_ride", `{"day":"`+inDays(1)+`","km":40}`); e != "" {
		t.Fatalf("plan_route_ride: %v", e)
	}
	if _, e := planCall(t, mux, "wra_plan", "plan_route_ride", refused); e == "" || shelf() != 1 {
		t.Errorf("a refused day on a road already on the shelf: %q, and the shelf holds %d", e, shelf())
	}
}

// A block cut off halfway, by the coach hanging up or the call's time running
// out, comes off the plan whole, like one that was refused.
func TestABlockCutOffHalfwayComesOffThePlan(t *testing.T) {
	mux, st, user := setup(t)
	saved, e := planCall(t, mux, "wra_plan", "create_workout", `{"workout":`+sweetSpot+`}`)
	if e != "" {
		t.Fatalf("create_workout: %v", e)
	}
	ctx, hangUp := context.WithCancel(t.Context())
	defer hangUp()
	posts := 0
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			if posts++; posts == 3 {
				hangUp()
			}
		}
		mux.ServeHTTP(w, r)
	})
	s := New(st, &fakeTokens{user: &user}, api, metadataURL, slog.New(slog.DiscardHandler))
	entry := func(d string) string { return `{"workoutId":"` + fmt.Sprint(saved["id"]) + `","day":"` + d + `"}` }
	block := `{"plans":[` + entry(inDays(1)) + `,` + entry(inDays(2)) + `,` + entry(inDays(3)) + `]}`
	if out, err := s.planBlock(ctx, user, json.RawMessage(block)); err == nil {
		t.Fatalf("plan_block answered %v after the coach hung up", out)
	}
	if left, err := s.ownPlan(t.Context(), user); err != nil || len(left) != 0 {
		t.Errorf("half a block stayed on the plan: %v (%v)", left, err)
	}
}
