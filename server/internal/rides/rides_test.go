package rides

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/natrontech/wattroom/server/internal/testx"
	"io"
	"log/slog"
	"math"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/store/storetest"
	"github.com/natrontech/wattroom/server/internal/workout"
)

type harness struct {
	mux   *http.ServeMux
	store *store.Store
	users *testx.Users
}

func setup(t *testing.T) *harness {
	t.Helper()
	return setupWith(t, slog.New(slog.DiscardHandler))
}

// setupWith is setup with the service logging to log, for a test that reads
// what a save logged.
func setupWith(t *testing.T, log *slog.Logger) *harness {
	t.Helper()
	st := storetest.Open(t)

	users := &testx.Users{ByToken: map[string]db.User{}}
	for _, name := range []string{"alice", "bob"} {
		u, err := st.Queries.CreateUser(t.Context(), db.CreateUserParams{
			DisplayName: name, FtpWatts: 250, WeightKg: 70,
		})
		if err != nil {
			t.Fatalf("create user: %v", err)
		}
		users.ByToken[name] = u
		t.Cleanup(func() {
			_, _ = st.Pool.Exec(context.Background(), "delete from users where id = $1", u.ID)
		})
	}
	mux := http.NewServeMux()
	New(st, users, log).Register(mux)
	return &harness{mux: mux, store: st, users: users}
}

// save posts one ride and returns its id — the only way to get a row with a
// real sample blob behind it, which is what the detail endpoint reads.
func (h *harness) save(t *testing.T, user string, seconds, watts int) string {
	t.Helper()
	status, body := call(t, h.mux, user, http.MethodPost, "/api/rides", rideBody(seconds, watts))
	if status == http.StatusOK {
		t.Fatalf("create: 200 — the dedupe fired, two fixture starts collided: %v", body)
	}
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, body)
	}
	id, _ := body["id"].(string)
	return id
}

// crewRide turns a saved solo ride into a crew session's ride with one medal
// on it — what the POST endpoint cannot make, and what the detail page has to
// name.
func (h *harness) crewRide(t *testing.T, id, medal string) pgtype.UUID {
	t.Helper()
	rideID, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("ride id: %v", err)
	}
	alice := h.users.ByToken["alice"].ID
	crew := testx.Crew(t, h.store, "Pain Cave", alice)
	voice, err := store.ParseUUID(testx.Voice(t, h.store, crew, "Sprint Lane", false))
	if err != nil {
		t.Fatalf("voice channel: %v", err)
	}
	if _, err := h.store.Pool.Exec(t.Context(),
		"update rides set crew_id = $1, channel_id = $2 where id = $3", crew, voice, rideID); err != nil {
		t.Fatalf("attach crew: %v", err)
	}
	if err := h.store.Queries.CreateMedal(t.Context(), db.CreateMedalParams{
		CrewID: crew, UserID: alice, RideID: rideID, Kind: medal,
	}); err != nil {
		t.Fatalf("create medal: %v", err)
	}
	return rideID
}

// deliver opens the delivery record for one ride and closes it the way the
// uploader would: an id from the destination, or the sentence it refused
// with. Exactly one of the two, because a row carries one of them at a time.
func (h *harness) deliver(t *testing.T, id string, remoteID *int64, lastError *string) {
	t.Helper()
	rideID, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("ride id: %v", err)
	}
	if err := h.store.Queries.StartRideExport(t.Context(), db.StartRideExportParams{
		RideID: rideID, Destination: exportDestination,
	}); err != nil {
		t.Fatalf("start export: %v", err)
	}
	if remoteID != nil {
		if err := h.store.Queries.FinishRideExport(t.Context(), db.FinishRideExportParams{
			RideID: rideID, Destination: exportDestination, RemoteID: remoteID,
		}); err != nil {
			t.Fatalf("finish export: %v", err)
		}
		return
	}
	// MaxAttempts 1: one spent attempt is the last one, which is the state
	// that keeps last_error on the wire.
	if err := h.store.Queries.FailRideExport(t.Context(), db.FailRideExportParams{
		RideID: rideID, Destination: exportDestination, LastError: lastError, MaxAttempts: 1,
	}); err != nil {
		t.Fatalf("fail export: %v", err)
	}
}

func call(t *testing.T, mux *http.ServeMux, user, method, path, body string) (int, map[string]any) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequestWithContext(t.Context(), method, path, reader)
	if user != "" {
		req.Header.Set("X-Test-User", user)
	}
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)
	var decoded map[string]any
	_ = json.NewDecoder(w.Body).Decode(&decoded)
	return w.Code, decoded
}

// Each body starts at its own time: a save at the same start is the same
// ride now (FindRideAt), and two rides a test means two start times — six
// hours apart, the longest ride a save accepts, because two that shared a
// second would be refused as the overlap they are (#3044).
var rideBodies atomic.Int64

// rideBase is read from the clock ONCE, truncated to the second the wire
// format carries. Two calls at T and T+δ used to produce floor(T)-N and
// floor(T+δ)-N-1, which are equal exactly when δ crosses a second boundary —
// a chance of δ itself per pair of saves, ~10 % under -race on a shared
// database — and the server then deduped the second ride as a retry of the
// first (200, not 201). Three tests flaked on it in one night (#1598, then
// TestExportEmptyAndCorruptSamples and TestBestRideOfWorkout). With one base,
// the counter alone decides the start.
var rideBase = time.Now().Truncate(time.Second).Add(-time.Hour)

// nextStart is the next fixture ride's start.
func nextStart() time.Time {
	return rideBase.Add(-time.Duration(rideBodies.Add(1)) * protocol.MaxRideSamples * time.Second)
}

func rideBody(seconds, watts int) string {
	return rideBodyAt(seconds, watts, nextStart())
}

// rideBodyAt is rideBody with the start chosen by the test.
func rideBodyAt(seconds, watts int, start time.Time) string {
	samples := make([]string, seconds)
	for i := range samples {
		samples[i] = fmt.Sprintf(`{"watts":%d,"cadence":90}`, watts)
	}
	return fmt.Sprintf(
		`{"workoutName":"Openers","workoutJson":"{\"name\":\"Openers\",\"steps\":[{\"type\":\"steady\",\"seconds\":%d,\"target\":0.8}]}","startedAt":%q,"samples":[%s]}`,
		seconds, start.Format(time.RFC3339), strings.Join(samples, ","))
}

// A ride trimmed to 90 % scores against the target the rider was actually
// given (#1530). The live meter bands the biased target, so a rider holding
// 180 W on a 200 W block trimmed to 90 % reads 100 % all session; this side
// re-scored the workout as written and handed back 0 %, which is the number
// the ride's own page showed.
func TestSoloRideScoresTheRidersOwnTrim(t *testing.T) {
	h := setup(t)

	samples := make([]string, 120)
	for i := range samples {
		// 0.9 × (0.8 × 250 W) = 180 W: dead on the trimmed target, and well
		// outside the ±10 W band around the untrimmed 200 W.
		samples[i] = `{"watts":180,"cadence":90,"bias":0.9}`
	}
	body := fmt.Sprintf(
		`{"workoutName":"Openers","workoutJson":"{\"name\":\"Openers\",\"steps\":[{\"type\":\"steady\",\"seconds\":120,\"target\":0.8}]}","startedAt":%q,"samples":[%s]}`,
		nextStart().Format(time.RFC3339),
		strings.Join(samples, ","))

	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, got)
	}
	if execution, _ := got["execution"].(float64); execution < 0.99 {
		t.Fatalf("a ride held on its own trimmed target scored %v, not 100 %%: %v", got["execution"], got)
	}

	// And a trim outside what the rider could have set is refused at the
	// boundary rather than clamped silently (errors.md).
	out := strings.ReplaceAll(body, `"bias":0.9`, `"bias":2.5`)
	if status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", out); status != http.StatusBadRequest {
		t.Fatalf("bias out of range: %d %v", status, got)
	}
}

// A solo ride that paused mid-block scores by the workout second each sample
// carries, not by its place in the array (#1733): 30 s stopped at second 30
// used to shift the rest of the ride half a block over.
func TestSoloRideScoresByTheWorkoutClock(t *testing.T) {
	h := setup(t)

	var samples []string
	stamp := func(watts, clock int) {
		samples = append(samples, fmt.Sprintf(`{"watts":%d,"cadence":90,"clock":%d}`, watts, clock))
	}
	for i := 0; i < 30; i++ {
		stamp(200, i)
	}
	for i := 0; i < 30; i++ {
		samples = append(samples, `{"watts":0,"cadence":0,"clock":29}`)
	}
	for i := 30; i < 60; i++ {
		stamp(200, i)
	}
	for i := 60; i < 120; i++ {
		stamp(100, i)
	}
	body := fmt.Sprintf(
		`{"workoutName":"Two blocks","workoutJson":"{\"name\":\"Two blocks\",\"steps\":[{\"type\":\"steady\",\"seconds\":60,\"target\":0.8},{\"type\":\"steady\",\"seconds\":60,\"target\":0.4}]}","startedAt":%q,"samples":[%s]}`,
		nextStart().Format(time.RFC3339),
		strings.Join(samples, ","))

	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, got)
	}
	if execution, _ := got["execution"].(float64); execution < 0.99 {
		t.Fatalf("a ride that paused mid-block and hit every target scored %v, not 100 %%: %v", got["execution"], got)
	}

	// A workout second outside any workout is refused at the boundary.
	for _, clock := range []int{-1, workout.MaxSeconds + 1} {
		out := strings.ReplaceAll(body, `"clock":29`, fmt.Sprintf(`"clock":%d`, clock))
		if status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", out); status != http.StatusBadRequest {
			t.Fatalf("clock %d out of range: %d %v", clock, status, got)
		}
	}
}

// Skip moves the workout second on, so two minutes ridden can end late in a
// long workout: the ride is two minutes, not seven hours, and it saves (#4842).
func TestSoloRideSkippedPastSixHoursSaves(t *testing.T) {
	h := setup(t)

	samples := make([]string, 120)
	for i := range samples {
		watts, clock := 200, i
		if i >= 60 {
			watts, clock = 100, 7*60*60+i
		}
		samples[i] = fmt.Sprintf(`{"watts":%d,"cadence":90,"clock":%d}`, watts, clock)
	}
	body := fmt.Sprintf(
		`{"workoutName":"Long","workoutJson":"{\"name\":\"Long\",\"steps\":[{\"type\":\"steady\",\"seconds\":12600,\"target\":0.8},{\"type\":\"steady\",\"seconds\":12600,\"target\":0.6},{\"type\":\"steady\",\"seconds\":3600,\"target\":0.4}]}","startedAt":%q,"samples":[%s]}`,
		nextStart().Format(time.RFC3339),
		strings.Join(samples, ","))

	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, got)
	}
	if execution, _ := got["execution"].(float64); execution < 0.99 {
		t.Fatalf("a ride that skipped to its last block and hit every target scored %v, not 100 %%: %v", got["execution"], got)
	}
}

// The list says which rides never reached Strava (#1553): a failed delivery
// used to show only on the ride's own page, so finding three meant opening
// every row. A ride with no delivery record carries no state at all.
func TestRideListMarksAFailedDelivery(t *testing.T) {
	h := setup(t)
	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", rideBody(120, 200))
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, got)
	}
	rideID, _ := got["id"].(string)
	id, err := store.ParseUUID(rideID)
	if err != nil {
		t.Fatal(err)
	}
	// The listed state of one ride, by id — "" when the ride carries none.
	stateOf := func(want string) string {
		t.Helper()
		status, list := call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
		if status != http.StatusOK {
			t.Fatalf("list: %d %v", status, list)
		}
		rides, _ := list["rides"].([]any)
		for _, entry := range rides {
			ride, _ := entry.(map[string]any)
			if ride["id"] == want {
				state, _ := ride["exportState"].(string)
				return state
			}
		}
		t.Fatalf("ride %s is not on the list: %v", want, list)
		return ""
	}

	if err := h.store.Queries.StartRideExport(t.Context(), db.StartRideExportParams{RideID: id, Destination: "strava"}); err != nil {
		t.Fatal(err)
	}
	reason := "strava: 503"
	if err := h.store.Queries.FailRideExport(t.Context(), db.FailRideExportParams{
		RideID: id, Destination: "strava", LastError: &reason, MaxAttempts: 1,
	}); err != nil {
		t.Fatal(err)
	}
	if state := stateOf(rideID); state != "failed" {
		t.Fatalf("a failed delivery reads %q on the list", state)
	}

	// The same ride, with the delivery opened again, is pending — and a ride
	// that never had one says nothing.
	if _, err := h.store.Queries.RequeueRideExport(t.Context(), db.RequeueRideExportParams{RideID: id, Destination: "strava"}); err != nil {
		t.Fatal(err)
	}
	if state := stateOf(rideID); state != "pending" {
		t.Fatalf("a requeued delivery reads %q", state)
	}
	_, second := call(t, h.mux, "alice", http.MethodPost, "/api/rides", rideBody(120, 200))
	secondID, _ := second["id"].(string)
	if state := stateOf(secondID); state != "" {
		t.Fatalf("a ride never sent carries %q", state)
	}
}

// A second the rider's guard released is carried on the sample and left out
// of the score (#1796): a spiral trip at 40 W against a 200 W block used to
// read as ten misses on the ride page and none on the meter.
func TestSoloRideSkipsReleasedSeconds(t *testing.T) {
	h := setup(t)
	var samples []string
	for i := 0; i < 90; i++ {
		samples = append(samples, fmt.Sprintf(`{"watts":200,"cadence":90,"clock":%d}`, i))
	}
	for i := 90; i < 120; i++ {
		samples = append(samples, fmt.Sprintf(`{"watts":40,"cadence":70,"clock":%d,"released":true}`, i))
	}
	body := fmt.Sprintf(
		`{"workoutName":"Openers","workoutJson":"{\"name\":\"Openers\",\"steps\":[{\"type\":\"steady\",\"seconds\":120,\"target\":0.8}]}","startedAt":%q,"samples":[%s]}`,
		nextStart().Format(time.RFC3339),
		strings.Join(samples, ","))
	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, got)
	}
	if execution, _ := got["execution"].(float64); execution < 0.99 {
		t.Fatalf("released seconds counted against the ride: %v", got["execution"])
	}
}

// The list is paged by start (#1549): the second page begins strictly
// before the oldest row the client holds. The cursor is a pair since #2064,
// so the page after the newest ride is asked for by its start AND its id.
func TestRideListPagesByStart(t *testing.T) {
	h := setup(t)
	base := time.Now().Add(-2 * time.Hour)
	for i := range 3 {
		body := rideBodyAt(120, 200, base.Add(time.Duration(i)*10*time.Minute))
		if status, _ := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body); status != http.StatusCreated {
			t.Fatalf("save %d: %d", i, status)
		}
	}
	status, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
	rides, _ := body["rides"].([]any)
	if status != http.StatusOK || len(rides) != 3 || body["more"] != false {
		t.Fatalf("first page: %d %v", status, body)
	}
	newest, _ := rides[0].(map[string]any)
	newestStart, _ := newest["startedAt"].(string)
	newestID, _ := newest["id"].(string)
	status, body = call(t, h.mux, "alice", http.MethodGet,
		"/api/rides?before="+url.QueryEscape(newestStart)+"&beforeId="+url.QueryEscape(newestID), "")
	older, _ := body["rides"].([]any)
	if status != http.StatusOK || len(older) != 2 {
		t.Fatalf("page before the newest: %d %v", status, body)
	}
	for _, row := range older {
		if fields, _ := row.(map[string]any); fields["id"] == newest["id"] {
			t.Fatalf("the newest ride came back on the page before it")
		}
	}
}

func TestSoloRideSaveAndList(t *testing.T) {
	h := setup(t)

	if status, _ := call(t, h.mux, "", http.MethodPost, "/api/rides", rideBody(120, 200)); status != http.StatusUnauthorized {
		t.Fatalf("anon: %d", status)
	}

	// 120 s at 200 W against 0.8×250 = 200 W target: execution 1.0, 24 kJ.
	status, body := call(t, h.mux, "alice", http.MethodPost, "/api/rides", rideBody(120, 200))
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, body)
	}
	kj, _ := body["kj"].(float64)
	execution, _ := body["execution"].(float64)
	if kj != 24 || execution < 0.99 {
		t.Fatalf("scoring: %v", body)
	}
	if body["room"] != nil && body["room"] != false {
		t.Fatalf("solo ride marked as room ride: %v", body)
	}

	status, body = call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
	rides, _ := body["rides"].([]any)
	if status != http.StatusOK || len(rides) != 1 {
		t.Fatalf("list: %d %v", status, body)
	}

	// Under a minute is a misclick, same rule the room saver uses.
	if status, body = call(t, h.mux, "alice", http.MethodPost, "/api/rides", rideBody(30, 200)); status != http.StatusBadRequest || body["field"] != "samples" {
		t.Fatalf("short ride: %d %v", status, body)
	}
	// Out-of-range watts bounce.
	bad := strings.Replace(rideBody(60, 200), `"watts":200`, `"watts":9000`, 1)
	if status, body = call(t, h.mux, "alice", http.MethodPost, "/api/rides", bad); status != http.StatusBadRequest || body["field"] != "samples" {
		t.Fatalf("bad watts: %d %v", status, body)
	}
}

func TestShareWithFriends(t *testing.T) {
	h := setup(t)
	status, body := call(t, h.mux, "alice", http.MethodPost, "/api/rides", rideBody(120, 200))
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, body)
	}
	id, _ := body["id"].(string)
	path := "/api/rides/" + id

	shared := func() any {
		_, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
		rides, _ := body["rides"].([]any)
		first, _ := rides[0].(map[string]any)
		return first["sharedWithFriends"]
	}
	// Private by default.
	if shared() != false {
		t.Fatalf("new ride not private")
	}

	tests := []struct {
		name string
		user string
		path string
		body string
		want int
	}{
		{"signed out", "", path, `{"sharedWithFriends":true}`, http.StatusUnauthorized},
		{"missing flag", "alice", path, `{}`, http.StatusBadRequest},
		{"unknown field", "alice", path, `{"shared":true}`, http.StatusBadRequest},
		{"malformed id", "alice", "/api/rides/nope", `{"sharedWithFriends":true}`, http.StatusBadRequest},
		{"not the owner", "bob", path, `{"sharedWithFriends":true}`, http.StatusNotFound},
		{"owner shares", "alice", path, `{"sharedWithFriends":true}`, http.StatusOK},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if status, body := call(t, h.mux, tt.user, http.MethodPatch, tt.path, tt.body); status != tt.want {
				t.Fatalf("status %d, want %d: %v", status, tt.want, body)
			}
		})
	}
	if shared() != true {
		t.Fatalf("share did not stick")
	}
	// And back — the undo path.
	if status, _ := call(t, h.mux, "alice", http.MethodPatch, path, `{"sharedWithFriends":false}`); status != http.StatusOK {
		t.Fatalf("unshare: %d", status)
	}
	if shared() != false {
		t.Fatalf("unshare did not stick")
	}
}

func TestRideDetail(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	path := "/api/rides/" + id

	tests := []struct {
		name string
		user string
		path string
		want int
	}{
		{"signed out", "", path, http.StatusUnauthorized},
		{"malformed id", "alice", "/api/rides/nope", http.StatusBadRequest},
		{"not the owner", "bob", path, http.StatusNotFound},
		{"absent ride", "alice", "/api/rides/00000000-0000-0000-0000-000000000000", http.StatusNotFound},
		{"owner opens it", "alice", path, http.StatusOK},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if status, body := call(t, h.mux, tt.user, http.MethodGet, tt.path, ""); status != tt.want {
				t.Fatalf("status %d, want %d: %v", status, tt.want, body)
			}
		})
	}

	// The blob comes back as the per-second series it is stored for
	// (ADR-0016): one read, when the rider opens the ride.
	_, body := call(t, h.mux, "alice", http.MethodGet, path, "")
	samples, _ := body["samples"].([]any)
	if len(samples) != 120 {
		t.Fatalf("samples: %d, want 120", len(samples))
	}
	first, _ := samples[0].(map[string]any)
	if first["watts"] != float64(200) || first["cadence"] != float64(90) {
		t.Fatalf("sample: %v", first)
	}
	// 120 s at a flat 200 W: normalised power is the average.
	if body["normWatts"] != float64(200) || body["kj"] != float64(24) {
		t.Fatalf("numbers: %v", body)
	}
	if body["crew"] != nil || body["channel"] != nil {
		t.Fatalf("solo ride claims a place: crew %v channel %v", body["crew"], body["channel"])
	}
	if medals, _ := body["medals"].([]any); len(medals) != 0 {
		t.Fatalf("medals on a solo ride: %v", medals)
	}
	// The page shows and flips the share state, and the ride's own curve
	// (#1691): 120 s flat at 200 W has a 5 s and a 1 min best, no 5 min.
	if body["sharedWithFriends"] != false {
		t.Fatalf("a fresh ride is not private: %v", body["sharedWithFriends"])
	}
	curve, _ := body["curve"].(map[string]any)
	if curve["best5s"] != float64(200) || curve["best1m"] != float64(200) || curve["best5m"] != float64(0) {
		t.Fatalf("curve: %v", body["curve"])
	}
	if status, _ := call(t, h.mux, "alice", http.MethodPatch, path, `{"sharedWithFriends":true}`); status != http.StatusOK {
		t.Fatalf("share: %d", status)
	}
	if _, body := call(t, h.mux, "alice", http.MethodGet, path, ""); body["sharedWithFriends"] != true {
		t.Fatalf("the detail does not say the ride is shared: %v", body["sharedWithFriends"])
	}
}

// A delivery the ride outgrew says so on the ride page (#2281). AmendRide
// rebuilds a ride from a longer record after the session closed (#1536), and
// a delivery that already succeeded is never re-opened — so the destination
// keeps the short ride and only this field lets the page admit it. Without
// it the page reads "On Strava as activity N" beside a longer ride and
// nothing is ever wrong on screen.
func TestRideDetailSaysWhenTheRideOutgrewItsDelivery(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	// The number is this test's own invention: no payload from the
	// destination is ever fixtured in this repository (AGENTS.md).
	remoteID := int64(4242424242)
	h.deliver(t, id, &remoteID, nil)

	exportOf := func() map[string]any {
		t.Helper()
		status, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides/"+id, "")
		if status != http.StatusOK {
			t.Fatalf("ride detail: %d %v", status, body)
		}
		export, _ := body["export"].(map[string]any)
		if export == nil {
			t.Fatalf("a delivered ride carries no delivery record: %v", body)
		}
		return export
	}
	if got, ok := exportOf()["staleSince"]; ok {
		t.Fatalf("a delivery nothing outgrew is stale since %v", got)
	}

	rideID, err := store.ParseUUID(id)
	if err != nil {
		t.Fatal(err)
	}
	if err := h.store.Queries.MarkRideExportStale(t.Context(), rideID); err != nil {
		t.Fatal(err)
	}
	if _, ok := exportOf()["staleSince"].(string); !ok {
		t.Fatalf("the ride outgrew its delivery and the page is not told: %v", exportOf())
	}
}

func TestRideDetailNamesItsCrewAndMedals(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	h.crewRide(t, id, "diesel")

	status, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides/"+id, "")
	if status != http.StatusOK {
		t.Fatalf("detail: %d %v", status, body)
	}
	crew, _ := body["crew"].(map[string]any)
	if crew["name"] != "Pain Cave" {
		t.Fatalf("crew: %v", body["crew"])
	}
	medals, _ := body["medals"].([]any)
	if len(medals) != 1 {
		t.Fatalf("medals: %v", medals)
	}
	// The crew's name, under its own key and — for one release — the old one (#3361).
	if medal, _ := medals[0].(map[string]any); medal["kind"] != "diesel" || medal["crewName"] != "Pain Cave" || medal["roomName"] != nil {
		t.Fatalf("medal: %v", medals[0])
	}
}

func TestDeleteRide(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	path := "/api/rides/" + id

	tests := []struct {
		name string
		user string
		path string
		want int
	}{
		{"signed out", "", path, http.StatusUnauthorized},
		{"malformed id", "alice", "/api/rides/nope", http.StatusBadRequest},
		{"not the owner", "bob", path, http.StatusNotFound},
		{"absent ride", "alice", "/api/rides/00000000-0000-0000-0000-000000000000", http.StatusNotFound},
		{"owner deletes it", "alice", path, http.StatusNoContent},
		{"and it is gone", "alice", path, http.StatusNotFound},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if status, body := call(t, h.mux, tt.user, http.MethodDelete, tt.path, ""); status != tt.want {
				t.Fatalf("status %d, want %d: %v", status, tt.want, body)
			}
		})
	}

	// Gone from the table, not just from the endpoint.
	rideID, err := store.ParseUUID(id)
	if err != nil {
		t.Fatalf("ride id: %v", err)
	}
	var count int
	if err := h.store.Pool.QueryRow(t.Context(),
		"select count(*) from rides where id = $1", rideID).Scan(&count); err != nil {
		t.Fatalf("count: %v", err)
	}
	if count != 0 {
		t.Fatalf("the row survived the delete")
	}
	_, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
	if rides, _ := body["rides"].([]any); len(rides) != 0 {
		t.Fatalf("deleted ride still listed: %v", body)
	}
}

// levelFromXp is docs/SPEC.md's ladder — level n holds at 500 × n^1.6
// cumulative XP — restated here because the level itself is drawn on the web
// (web/src/lib/level.ts) from the lifetime XP this side serves. #1452 was a
// level falling, so these tests assert the level, not only the number under it.
func levelFromXp(xp int64) int {
	n := 0
	for math.Round(500*math.Pow(float64(n+1), 1.6)) <= float64(xp) {
		n++
	}
	return n
}

func (h *harness) totalXp(t *testing.T, user string) int64 {
	t.Helper()
	xp, err := h.store.Queries.UserTotalXp(t.Context(), h.users.ByToken[user].ID)
	if err != nil {
		t.Fatalf("total xp: %v", err)
	}
	return xp
}

// offset reads the one ledger row a deleted ride leaves behind, by the ride's
// own id — the ref DeleteRide writes, and the ledger's idempotency key.
func (h *harness) offset(t *testing.T, user, rideID string) (int64, bool) {
	t.Helper()
	var amount int64
	err := h.store.Pool.QueryRow(t.Context(),
		"select amount from xp_events where user_id = $1 and source = 'ride_deleted' and ref = $2",
		h.users.ByToken[user].ID, rideID).Scan(&amount)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false
	}
	if err != nil {
		t.Fatalf("read offset: %v", err)
	}
	return amount, true
}

// Deleting a ride deletes the record, not the fact that it was ridden
// (#1452, ADR-0047). The delete is hard, so the ride's XP leaves
// `sum(rides.xp)`; the offsetting `ride_deleted` ledger row is what holds
// `user_total_xp` — and therefore the level — exactly where it was.
func TestDeletingARideKeepsItsXpAndLevel(t *testing.T) {
	tests := []struct {
		name string
		// One entry per ride alice saves: seconds ridden, and at how many
		// watts. 3000 s at 250 W is 750 kJ, so a single one of these carries
		// the rider past level 1 and a lost ride would drop them to 0.
		rides [][2]int
		// How many of those rides she then throws away, oldest first.
		deletes int
		// The level the fixture must actually reach, so a case meant to catch
		// a fall cannot pass by starting at zero.
		floor int
	}{
		{"a ride worth a level", [][2]int{{3000, 250}}, 1, 1},
		{"a ride worth no xp at all", [][2]int{{120, 0}}, 1, 0},
		{"two successive deletes", [][2]int{{3000, 250}, {3000, 250}}, 2, 1},
		{"one of two, the other kept", [][2]int{{3000, 250}, {3000, 250}}, 1, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := setup(t)
			ids := make([]string, 0, len(tt.rides))
			for _, r := range tt.rides {
				ids = append(ids, h.save(t, "alice", r[0], r[1]))
			}
			before := h.totalXp(t, "alice")
			wantLevel := levelFromXp(before)
			if wantLevel < tt.floor {
				t.Fatalf("fixture reached level %d on %d xp, want at least %d — "+
					"a case that starts at level 0 cannot show a level failing to fall", wantLevel, before, tt.floor)
			}

			for i := range tt.deletes {
				if status, body := call(t, h.mux, "alice",
					http.MethodDelete, "/api/rides/"+ids[i], ""); status != http.StatusNoContent {
					t.Fatalf("delete %d: %d %v", i, status, body)
				}
				after := h.totalXp(t, "alice")
				if after != before {
					t.Fatalf("lifetime xp %d after %d delete(s), want %d unchanged — "+
						"the offsetting ledger row is missing or wrong", after, i+1, before)
				}
				if got := levelFromXp(after); got != wantLevel {
					t.Fatalf("level %d after %d delete(s), want %d — a level only goes up", got, i+1, wantLevel)
				}
			}

			// One row per deleted ride, keyed by that ride's id, carrying that
			// ride's own XP — never the whole lot on one row, and never a row
			// for a ride still there.
			offsets := int64(0)
			for i, id := range ids {
				amount, found := h.offset(t, "alice", id)
				if deleted := i < tt.deletes; found != deleted {
					t.Fatalf("ride %d: offsetting row found = %v, deleted = %v", i, found, deleted)
				}
				offsets += amount
			}
			var kept int64
			if err := h.store.Pool.QueryRow(t.Context(),
				"select coalesce(sum(xp), 0)::bigint from rides where user_id = $1",
				h.users.ByToken["alice"].ID).Scan(&kept); err != nil {
				t.Fatalf("kept xp: %v", err)
			}
			if kept+offsets != before {
				t.Fatalf("rides %d + offsets %d = %d, want %d — the two halves double-count or lose XP",
					kept, offsets, kept+offsets, before)
			}
		})
	}
}

// A ride's medals are its evidence: they go when it goes, by the FK, never by
// a cleanup pass someone has to remember to write.
func TestDeleteRideTakesItsMedals(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	rideID := h.crewRide(t, id, "hammer")

	if status, body := call(t, h.mux, "alice", http.MethodDelete, "/api/rides/"+id, ""); status != http.StatusNoContent {
		t.Fatalf("delete: %d %v", status, body)
	}
	medals, err := h.store.Queries.ListRideMedals(t.Context(), rideID)
	if err != nil {
		t.Fatalf("list medals: %v", err)
	}
	if len(medals) != 0 {
		t.Fatalf("medals outlived their ride: %v", medals)
	}
}

// A retried save is the same ride (audit 2026-09-09): the recovery card
// re-posts a ride whose answer was lost, and the row has no key of its own.
// It answers the same body as the first save, XP and Batzen included (#4606):
// it used to answer the id alone, and the closing card showed no Batzen and
// the client's own guess at the XP.
func TestSavingTheSameRideTwiceIsOneRide(t *testing.T) {
	h := setup(t)
	body := rideBody(600, 250)
	status, first := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusCreated {
		t.Fatalf("first save: %d %v", status, first)
	}
	if first["xp"] == nil || first["batzen"] == nil {
		t.Fatalf("first save answered %v, want its XP and Batzen", first)
	}
	status, second := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusOK || !reflect.DeepEqual(second, first) {
		t.Fatalf("second save: %d %v, want 200 with the first answer %v", status, second, first)
	}
	status, list := call(t, h.mux, "alice", http.MethodGet, "/api/rides", "")
	if rides, _ := list["rides"].([]any); status != http.StatusOK || len(rides) != 1 {
		t.Fatalf("rides after two saves: %d %v, want one", status, list)
	}
}

// The ride page's "against your best" asks the server (#1687): the hardest
// ride of the same workout over the whole history, never the ride itself.
func TestBestRideOfWorkout(t *testing.T) {
	h := setup(t)
	weak := h.save(t, "alice", 600, 180)
	strong := h.save(t, "alice", 600, 260)
	if status, _ := call(t, h.mux, "", http.MethodGet, "/api/rides/best?workout=Openers", ""); status != http.StatusUnauthorized {
		t.Fatalf("signed out: %d, want 401", status)
	}
	if status, _ := call(t, h.mux, "alice", http.MethodGet, "/api/rides/best", ""); status != http.StatusBadRequest {
		t.Fatalf("no workout named: %d, want 400", status)
	}
	if status, _ := call(t, h.mux, "alice", http.MethodGet, "/api/rides/best?workout=Openers&except=nope", ""); status != http.StatusBadRequest {
		t.Fatalf("a malformed except: %d, want 400", status)
	}
	status, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides/best?workout=Openers&except="+weak, "")
	best, _ := body["ride"].(map[string]any)
	if status != http.StatusOK || best["id"] != strong {
		t.Fatalf("best of Openers: %d %v, want the 260 W ride", status, body)
	}
	// Excluding the best itself hands back the other, never the same ride.
	_, body = call(t, h.mux, "alice", http.MethodGet, "/api/rides/best?workout=Openers&except="+strong, "")
	if other, _ := body["ride"].(map[string]any); other["id"] != weak {
		t.Fatalf("best except the best: %v, want the 180 W ride", body)
	}
	// Without `except` at all (#2249): the parameter is optional, and the
	// query used to compare against NULL — `id <> NULL` is NULL, never true —
	// so this answered "no best ride" for every rider and every workout.
	_, body = call(t, h.mux, "alice", http.MethodGet, "/api/rides/best?workout=Openers", "")
	if best, _ := body["ride"].(map[string]any); best["id"] != strong {
		t.Fatalf("best of Openers with no except: %v, want the 260 W ride", body)
	}
	if _, body := call(t, h.mux, "alice", http.MethodGet, "/api/rides/best?workout=Nothing", ""); body["ride"] != nil {
		t.Fatalf("a workout never ridden: %v, want ride null", body)
	}
	// Another rider's history is not this rider's best.
	if _, body := call(t, h.mux, "bob", http.MethodGet, "/api/rides/best?workout=Openers", ""); body["ride"] != nil {
		t.Fatalf("bob sees alice's best: %v", body)
	}
}

// rawGet issues one GET as alice, with or without a personal token, and
// hands back the raw bytes rather than a decoded map: what a bearer may read
// is a question about the whole body, fields nobody has written yet included.
func rawGet(t *testing.T, h *harness, path string, bearer bool) (int, string) {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil)
	req.Header.Set("X-Test-User", "alice")
	if bearer {
		req.Header.Set("Authorization", "Bearer wrt_"+strings.Repeat("0", 64))
	}
	rec := httptest.NewRecorder()
	h.mux.ServeHTTP(rec, req)
	return rec.Code, rec.Body.String()
}

// A personal token reads summaries only (#1757, ADR-0008): the per-second
// record and the .fit refuse a bearer whatever source authenticated it.
func TestABearerNeverReadsTheRecord(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	for _, path := range []string{"/api/rides/" + id, "/api/rides/" + id + "/export"} {
		if code, _ := rawGet(t, h, path, true); code != http.StatusForbidden {
			t.Fatalf("%s with a bearer: %d, want 403", path, code)
		}
	}
	if status, _ := call(t, h.mux, "alice", http.MethodGet, "/api/rides", ""); status != http.StatusOK {
		t.Fatalf("the summary list: %d", status)
	}
}

// The delivery record — the destination's own number for the ride, and what
// it said when it refused one — never crosses a bearer (ADR-0017's amendment,
// #1760). A ride we recorded and uploaded is ours; the copy the destination
// hands back is theirs (AGENTS.md), and RESEARCH §13.5 makes the cost of
// being wrong asymmetric enough that it stays on the account.
//
// Today that holds only because the detail route refuses a bearer outright,
// which is an incidental guard and not the rule: the summary list a bearer
// CAN read already carries `exportState`, so the next field added beside it
// would walk around every 403 in this package without touching one. So this
// asserts the values, not the shape — every GET the service registers is
// swept for them, and a `remoteId` on a summary fails here.
func TestABearerNeverReadsTheDeliveryRecord(t *testing.T) {
	h := setup(t)
	// Both sentinels are invented here: no payload from the destination is
	// ever fixtured in this repository (AGENTS.md).
	remoteID := int64(4242424242)
	refusal := "sentinel: the destination refused this one"
	number := strconv.FormatInt(remoteID, 10)

	// One record of each kind: a row carries the number or the sentence, not
	// both, so proving one field off the wire would prove nothing about the
	// other.
	records := []struct{ ride, sentinel string }{
		{h.save(t, "alice", 120, 200), number},
		{h.save(t, "alice", 120, 210), refusal},
	}
	h.deliver(t, records[0].ride, &remoteID, nil)
	h.deliver(t, records[1].ride, nil, &refusal)

	// The fixture reaches the owner's own page first. Without this the sweep
	// below passes on an empty table and says nothing at all.
	for _, record := range records {
		code, body := rawGet(t, h, "/api/rides/"+record.ride, false)
		if code != http.StatusOK || !strings.Contains(body, record.sentinel) {
			t.Fatalf("the owner's own ride page: %d, and %q is not in it — the fixture never landed: %s",
				code, record.sentinel, body)
		}
	}

	paths := []string{"/api/rides", "/api/rides/best?workout=Openers"}
	for _, record := range records {
		paths = append(paths, "/api/rides/"+record.ride,
			"/api/rides/"+record.ride+"/export", "/api/rides/"+record.ride+"/card.png")
	}
	for _, path := range paths {
		code, body := rawGet(t, h, path, true)
		if code == http.StatusNotFound {
			t.Fatalf("%s is not a route this service serves — the sweep is reading a typo, not an answer", path)
		}
		for _, sentinel := range []string{number, refusal} {
			if strings.Contains(body, sentinel) {
				t.Errorf("%s answered a bearer with the delivery record (%q): %s", path, sentinel, body)
			}
		}
	}
}

// #1400: a ramp test is saved as a ride and the ride is not scored. The
// workout is the shape buildRampTest() produces — a warmup and steady steps
// in absolute watts — so nothing but its own `unscored` flag keeps the score
// out of the row, off the ride page, and out of the XP bonus.
func TestRampTestIsSavedUnscoredAndPaysNoExecutionBonus(t *testing.T) {
	h := setup(t)

	samples := make([]string, 120)
	for i := range samples {
		// Dead on each step in turn, which is what a trainer in ERG produces:
		// the rider does not choose this number, the ramp does.
		watts := 100
		if i >= 60 {
			watts = 120
		}
		samples[i] = fmt.Sprintf(`{"watts":%d,"cadence":90}`, watts)
	}
	steps := `{\"type\":\"steady\",\"seconds\":60,\"watts\":100},{\"type\":\"steady\",\"seconds\":60,\"watts\":120}`
	body := func(flag string) string {
		return fmt.Sprintf(
			`{"workoutName":"Ramp test","workoutJson":"{\"name\":\"Ramp test\",%s\"steps\":[%s]}","startedAt":%q,"samples":[%s]}`,
			flag, steps, nextStart().Format(time.RFC3339),
			strings.Join(samples, ","))
	}

	// The ramp first, on an account with no ride this week — so the streak
	// bonus is zero and XP is the ride's own work and nothing else.
	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body(`\"unscored\":true,`))
	if status != http.StatusCreated {
		t.Fatalf("unscored create: %d %v", status, got)
	}
	if got["executionScored"] != false {
		t.Fatalf("a ramp test is not scored: %v", got)
	}
	if execution, _ := got["execution"].(float64); execution != 0 {
		t.Fatalf("execution %v, want 0 — a score left in the row is still paid as XP: %v", execution, got)
	}
	kj, _ := got["kj"].(float64)
	xp, _ := got["xp"].(float64)
	if kj == 0 || xp != kj {
		t.Fatalf("xp %v, want the ride's %v kJ and no execution bonus: %v", xp, kj, got)
	}

	// The control: the same ride without the flag is scorable and, because a
	// trainer in ERG holds the rider on the target, scores near 1.0 — the
	// bogus number, and the ~50 XP it used to pay for riding to failure.
	status, got = call(t, h.mux, "alice", http.MethodPost, "/api/rides", body(""))
	if status != http.StatusCreated {
		t.Fatalf("scored create: %d %v", status, got)
	}
	if got["executionScored"] != true {
		t.Fatalf("steady steps are scorable: %v", got)
	}
	execution, _ := got["execution"].(float64)
	if execution < 0.99 {
		t.Fatalf("on-target ramp scored %v, want ~1 (the number this fixes): %v", execution, got)
	}
	if scoredXP, _ := got["xp"].(float64); scoredXP < xp+math.Round(execution*50) {
		t.Fatalf("scored xp %v did not include the execution bonus: %v", scoredXP, got)
	}
}

// A free ride (ADR-0059) has no workout: the rider set watts or grade by
// hand. It saves as the empty, unscored workout a game session already
// saves as — and an empty workout that is not marked so is still refused,
// since that is a client that lost its steps.
func TestAFreeRideSavesWithNoWorkout(t *testing.T) {
	h := setup(t)
	samples := make([]string, 120)
	for i := range samples {
		samples[i] = `{"watts":150,"cadence":88}`
	}
	body := func(flag string) string {
		return fmt.Sprintf(
			`{"workoutName":"Free ride","workoutJson":"{\"name\":\"Free ride\",%s\"steps\":[]}","startedAt":%q,"samples":[%s]}`,
			flag, nextStart().Format(time.RFC3339),
			strings.Join(samples, ","))
	}

	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body(`\"unscored\":true,`))
	if status != http.StatusCreated {
		t.Fatalf("free ride: %d %v", status, got)
	}
	if got["executionScored"] != false || got["workoutName"] != "Free ride" {
		t.Fatalf("a free ride is unscored and named so: %v", got)
	}

	status, got = call(t, h.mux, "alice", http.MethodPost, "/api/rides", body(""))
	if status != http.StatusBadRequest || got["field"] != "workoutJson" {
		t.Fatalf("an empty workout not marked unscored: %d %v, want 400 on workoutJson", status, got)
	}
}
