package crews

// The crew's schedule — the tests for crew_schedule.go (#2440). Answers and
// declines are in schedule_test.go; the shelf and the feeds' bounds in
// session_ceiling_test.go.

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// planWorkout is ten minutes steady — a workout the engine rides, long
// enough for a feed to give it an end.
const planWorkout = `{"name":"Openers","steps":[{"type":"steady","seconds":600,"target":0.75}]}`

// crewWithChannel is alice's crew with bob in it and one open voice channel,
// the shape every test below starts from.
func (h *harness) crewWithChannel(t *testing.T) (db.GetCrewRow, pgtype.UUID) {
	t.Helper()
	crew := h.newCrew(t, "alice", "Planners")
	h.join(t, "bob", crew)
	return crew, h.channel(t, crew, "voice", "Pain Cave", false)
}

func schedulePath(crew db.GetCrewRow, rest ...string) string {
	return crewPath(crew, "/schedule"+strings.Join(rest, ""))
}

// crewPlanBody is one POST to the crew's schedule; channel "" names none.
func crewPlanBody(startsAt time.Time, channel string) string {
	return namedPlanBody("Openers", startsAt, channel)
}

// namedPlanBody is crewPlanBody under a name of its own — a feed's SUMMARY,
// or two plans a test has to tell apart.
func namedPlanBody(name string, startsAt time.Time, channel string) string {
	return fmt.Sprintf(`{"workoutName":%q,"workoutJson":%q,"startsAt":%q,"channelId":%q}`,
		name, planWorkout, startsAt.UTC().Format(time.RFC3339), channel)
}

// planSession plans one session as who and hands back its id. The plan is
// the fixture here, so a refusal ends the test.
func (h *harness) planSession(t *testing.T, who string, crew db.GetCrewRow, name string, at time.Time, channel string) string {
	t.Helper()
	status, body := h.call(t, who, http.MethodPost, schedulePath(crew), namedPlanBody(name, at, channel))
	if status != http.StatusCreated {
		t.Fatalf("%s planning %s: %d %v", who, name, status, body)
	}
	id, _ := body["id"].(string)
	return id
}

// crewSchedule is the caller's view of the crew's calendar, by plan id.
func (h *harness) crewSchedule(t *testing.T, who string, crew db.GetCrewRow) map[string]map[string]any {
	t.Helper()
	status, body := h.call(t, who, http.MethodGet, schedulePath(crew), "")
	if status != http.StatusOK {
		t.Fatalf("%s reads the schedule: %d %v", who, status, body)
	}
	out := map[string]map[string]any{}
	list, _ := body["sessions"].([]any)
	for _, item := range list {
		entry, _ := item.(map[string]any)
		id, _ := entry["id"].(string)
		out[id] = entry
	}
	return out
}

// planSeenBy is one plan as viewer's schedule shows it; a plan missing from
// it ends the test, so no tally below can read zero off an absent row.
func (h *harness) planSeenBy(t *testing.T, viewer string, crew db.GetCrewRow, plan string) map[string]any {
	t.Helper()
	entry, ok := h.crewSchedule(t, viewer, crew)[plan]
	if !ok {
		t.Fatalf("%s's schedule has no plan %s", viewer, plan)
	}
	return entry
}

// count reads one of the plan's answer tallies. Absent is zero: the counts
// are omitempty, so "nobody is out" is a field that is not there.
func count(t *testing.T, plan map[string]any, key string) int {
	t.Helper()
	n, ok := plan[key].(float64)
	if !ok && plan[key] != nil {
		t.Fatalf("%s is not a number: %v", key, plan[key])
	}
	return int(n)
}

func TestCrewScheduleLifecycle(t *testing.T) {
	h := setup(t)
	notifier := &fakeNotifier{}
	h.svc.SetNotifier(notifier)
	crew, channel := h.crewWithChannel(t)
	h.join(t, "carol", crew)
	cave := store.UUIDString(channel)

	// Any member plans (SPEC roles matrix), naming a voice channel.
	status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(2*time.Hour), cave))
	if status != http.StatusCreated {
		t.Fatalf("a member's plan: %d %v", status, body)
	}
	plan, _ := body["id"].(string)
	// The mail names the crew and the channel (#2440).
	if mails := notifier.plans(t); len(mails) != 1 || mails[0].crew != crew.ID || mails[0].channel != channel {
		t.Errorf("the plan mail named %+v, want the crew and Pain Cave", mails)
	}

	// A plan longer than a day is refused like a pick is (#2868).
	long := `{"steps":[` + strings.Repeat(`{"type":"steady","seconds":14400,"target":0.5},`, 6) + `{"type":"steady","seconds":14400,"target":0.5}]}`
	if status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew), fmt.Sprintf(`{"workoutName":"Everest","workoutJson":%q,"startsAt":%q,"channelId":%q}`, long, time.Now().Add(time.Hour).UTC().Format(time.RFC3339), cave)); status != http.StatusBadRequest || body["field"] != "workoutJson" {
		t.Errorf("a 28 h plan: %d %v", status, body)
	}

	// Validation at the boundary: the past, and a channel that is not one of
	// this crew's voice channels, each name their field.
	if status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(-2*time.Hour), "")); status != http.StatusBadRequest || body["field"] != "startsAt" {
		t.Errorf("a past plan: %d %v", status, body)
	}
	text := store.UUIDString(h.channel(t, crew, "text", "general", false))
	for _, bad := range []string{text, "not-a-uuid", "00000000-0000-0000-0000-000000000000"} {
		if status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(time.Hour), bad)); status != http.StatusBadRequest || body["field"] != "channelId" {
			t.Errorf("a plan naming %q: %d %v", bad, status, body)
		}
	}

	// It is on the crew's calendar, with its channel, and it is bob's own.
	if entry := h.crewSchedule(t, "alice", crew)[plan]; entry == nil || entry["channelName"] != "Pain Cave" || entry["mine"] != nil {
		t.Fatalf("alice reads %v", entry)
	}
	if entry := h.crewSchedule(t, "bob", crew)[plan]; entry["mine"] != true {
		t.Errorf("bob's own plan does not say so: %v", entry)
	}
	// Outside the crew there is no calendar, and no session is no read at all.
	if status, _ := h.call(t, "", http.MethodGet, schedulePath(crew), ""); status != http.StatusUnauthorized {
		t.Errorf("signed out: %d", status)
	}

	// Move and cancel: the owner any plan, a member their own (SPEC). A move
	// is bounded like a plan, the past naming its field.
	later := fmt.Sprintf(`{"startsAt":%q}`, time.Now().Add(4*time.Hour).UTC().Format(time.RFC3339))
	if status, _ := h.call(t, "carol", http.MethodPatch, schedulePath(crew, "/", plan), later); status != http.StatusForbidden {
		t.Errorf("carol moved bob's plan: %d", status)
	}
	if status, body := h.call(t, "alice", http.MethodPatch, schedulePath(crew, "/", plan),
		fmt.Sprintf(`{"startsAt":%q}`, time.Now().Add(-2*time.Hour).UTC().Format(time.RFC3339))); status != http.StatusBadRequest || body["field"] != "startsAt" {
		t.Errorf("a move into the past: %d %v", status, body)
	}
	if status, _ := h.call(t, "alice", http.MethodPatch, schedulePath(crew, "/", plan), later); status != http.StatusNoContent {
		t.Errorf("the owner could not move it: %d", status)
	}
	newStart := time.Now().Add(5 * time.Hour).UTC().Format(time.RFC3339)
	if status, _ := h.call(t, "bob", http.MethodPatch, schedulePath(crew, "/", plan),
		fmt.Sprintf(`{"startsAt":%q}`, newStart)); status != http.StatusNoContent {
		t.Errorf("bob could not move his own: %d", status)
	}
	// The crew sees the new time.
	got, _ := time.Parse(time.RFC3339, fmt.Sprint(h.planSeenBy(t, "carol", crew, plan)["startsAt"]))
	if want, _ := time.Parse(time.RFC3339, newStart); !got.Equal(want) {
		t.Errorf("the moved time is not on the schedule: got %v, want %v", got, want)
	}
	if moved := notifier.movedTo(t); len(moved) != 2 {
		t.Errorf("two moves mailed %d times", len(moved))
	}
	if status, _ := h.call(t, "alice", http.MethodPatch, schedulePath(crew, "/00000000-0000-0000-0000-000000000000"), later); status != http.StatusNotFound {
		t.Errorf("an unknown plan: %d", status)
	}
	if status, _ := h.call(t, "carol", http.MethodDelete, schedulePath(crew, "/", plan), ""); status != http.StatusForbidden {
		t.Errorf("carol cancelled bob's plan: %d", status)
	}
	if status, _ := h.call(t, "bob", http.MethodDelete, schedulePath(crew, "/", plan), ""); status != http.StatusNoContent {
		t.Errorf("bob could not cancel his own: %d", status)
	}
	if status, _ := h.call(t, "bob", http.MethodDelete, schedulePath(crew, "/", plan), ""); status != http.StatusNotFound {
		t.Errorf("a second cancel: %d", status)
	}
	if sent := notifier.sent(t); len(sent) != 1 {
		t.Errorf("the cancel mailed %d times", len(sent))
	}

	// An admin cancels any plan (SPEC): carol, made one, takes bob's next.
	next := h.planSession(t, "bob", crew, "Openers", time.Now().Add(3*time.Hour), cave)
	h.makeCrewAdmin(t, crew, "carol")
	if status, _ := h.call(t, "carol", http.MethodDelete, schedulePath(crew, "/", next), ""); status != http.StatusNoContent {
		t.Errorf("an admin could not cancel bob's plan: %d", status)
	}
	if sent := notifier.sent(t); len(sent) != 2 {
		t.Errorf("two cancels mailed %d times", len(sent))
	}
}

// A plan naming a private channel is that channel's (#2440): to a member it
// does not admit, it is not on the calendar, cannot be answered, and does
// not count them among who has not answered.
func TestAPlanInAPrivateChannelIsItsPeoples(t *testing.T) {
	h := setup(t)
	crew, _ := h.crewWithChannel(t)
	h.join(t, "carol", crew)
	coaches := store.UUIDString(h.channel(t, crew, "voice", "Coaches", true))

	status, body := h.call(t, "alice", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(time.Hour), coaches))
	if status != http.StatusCreated {
		t.Fatalf("plan: %d %v", status, body)
	}
	plan, _ := body["id"].(string)
	if _, seen := h.crewSchedule(t, "bob", crew)[plan]; seen {
		t.Error("a member the channel does not admit sees its plan")
	}
	if status, _ := h.call(t, "bob", http.MethodPut, schedulePath(crew, "/", plan, "/rsvp"), ""); status != http.StatusNotFound {
		t.Errorf("bob answered a plan he cannot see: %d", status)
	}
	// Named into it, carol sees it — and alice's count of who has not
	// answered is the channel's people, not the crew.
	if _, err := h.store.Pool.Exec(t.Context(), "insert into channel_members (channel_id, user_id) values ($1, $2)",
		coaches, h.users.ByToken["carol"].ID); err != nil {
		t.Fatalf("name carol: %v", err)
	}
	if entry := h.crewSchedule(t, "carol", crew)[plan]; entry == nil {
		t.Fatal("named in, carol still cannot see the plan")
	}
	if entry := h.crewSchedule(t, "alice", crew)[plan]; count(t, entry, "unanswered") != 2 {
		t.Errorf("unanswered = %v, want 2 (alice and carol, not bob)", entry["unanswered"])
	} else if got := names(entry, "unansweredRiders"); !slices.Equal(got, []string{"alice", "carol"}) {
		t.Errorf("the organiser's unanswered names are %v, want [alice carol]", got)
	}
	// Planning into a private channel the planner cannot enter is refused
	// like a channel that is not there.
	if status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(time.Hour), coaches)); status != http.StatusBadRequest || body["field"] != "channelId" {
		t.Errorf("bob planned into a channel he cannot enter: %d %v", status, body)
	}
}

// The RSVP (#450, #1011, #1675): an in is named, an out is counted, the rest
// have not answered — and someone the crew banned is not coming.
func TestCrewRsvp(t *testing.T) {
	h := setup(t)
	crew, channel := h.crewWithChannel(t)
	h.join(t, "carol", crew)
	_, body := h.call(t, "alice", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(time.Hour), store.UUIDString(channel)))
	plan, _ := body["id"].(string)
	rsvp := schedulePath(crew, "/", plan, "/rsvp")

	if status, _ := h.call(t, "bob", http.MethodPut, rsvp, ""); status != http.StatusNoContent {
		t.Fatalf("bob in: %d", status)
	}
	if status, _ := h.call(t, "carol", http.MethodPut, rsvp, `{"going":false}`); status != http.StatusNoContent {
		t.Fatalf("carol out: %d", status)
	}
	entry := h.crewSchedule(t, "alice", crew)[plan]
	going, _ := entry["going"].([]any)
	if len(going) != 1 || count(t, entry, "out") != 1 || count(t, entry, "unanswered") != 1 {
		t.Fatalf("going %v out %v unanswered %v, want bob in, one out, alice unanswered", going, entry["out"], entry["unanswered"])
	}
	if mine := h.crewSchedule(t, "carol", crew)[plan]; mine["yourAnswer"] != "out" {
		t.Errorf("carol's own answer reads %v", mine["yourAnswer"])
	}
	if status, _ := h.call(t, "carol", http.MethodDelete, rsvp, ""); status != http.StatusNoContent {
		t.Fatalf("carol takes it back: %d", status)
	}
	h.banFromCrew(t, crew, "bob")
	entry = h.crewSchedule(t, "alice", crew)[plan]
	if going, _ := entry["going"].([]any); len(going) != 0 {
		t.Errorf("a banned rider is still listed as coming: %v", going)
	}
}

// names reads one of a plan's rider lists as its display names, in order.
func names(plan map[string]any, key string) []string {
	var out []string
	list, _ := plan[key].([]any)
	for _, item := range list {
		who, _ := item.(map[string]any)
		out = append(out, fmt.Sprint(who["displayName"]))
	}
	return out
}

// The organiser reads the names behind the counts (#2797): whoever may move
// or cancel a plan — its planner, the crew's owner and admins — sees who is
// out and who has not answered. Everyone else keeps #1011's counts, and the
// names are not in their payload at all.
func TestTheOrganiserSeesWhoAnswered(t *testing.T) {
	h := setup(t)
	crew, channel := h.crewWithChannel(t)
	h.join(t, "carol", crew)
	cave := store.UUIDString(channel)
	bobs := h.planSession(t, "bob", crew, "Openers", time.Now().Add(time.Hour), cave)
	alices := h.planSession(t, "alice", crew, "Sweet spot", time.Now().Add(2*time.Hour), "")
	for _, plan := range []string{bobs, alices} {
		if status, _ := h.call(t, "carol", http.MethodPut, schedulePath(crew, "/", plan, "/rsvp"), `{"going":false}`); status != http.StatusNoContent {
			t.Fatalf("carol out: %d", status)
		}
	}
	if status, _ := h.call(t, "bob", http.MethodPut, schedulePath(crew, "/", bobs, "/rsvp"), ""); status != http.StatusNoContent {
		t.Fatalf("bob in: %d", status)
	}

	for _, tc := range []struct {
		viewer, plan, why string
		out, unanswered   []string
	}{
		{"bob", bobs, "a member reads their own plan's names", []string{"carol"}, []string{"alice"}},
		{"bob", alices, "a member reads nobody else's", nil, nil},
		{"alice", bobs, "the owner reads every plan's", []string{"carol"}, []string{"alice"}},
		{"alice", alices, "the owner's own", []string{"carol"}, []string{"alice", "bob"}},
		{"carol", bobs, "the rider who said no reads counts", nil, nil},
	} {
		entry := h.planSeenBy(t, tc.viewer, crew, tc.plan)
		if got := names(entry, "outRiders"); !slices.Equal(got, tc.out) {
			t.Errorf("%s: %s reads out %v, want %v", tc.why, tc.viewer, got, tc.out)
		}
		if got := names(entry, "unansweredRiders"); !slices.Equal(got, tc.unanswered) {
			t.Errorf("%s: %s reads unanswered %v, want %v", tc.why, tc.viewer, got, tc.unanswered)
		}
		if count(t, entry, "out") != 1 {
			t.Errorf("%s: %s lost the out count: %v", tc.why, tc.viewer, entry["out"])
		}
	}

	// Made an admin, carol organises every plan too.
	h.makeCrewAdmin(t, crew, "carol")
	if got := names(h.planSeenBy(t, "carol", crew, bobs), "unansweredRiders"); !slices.Equal(got, []string{"alice"}) {
		t.Errorf("an admin reads unanswered %v on bob's plan, want [alice]", got)
	}
}

// sessionOpener is the hub as the start sees it: which channel was opened by
// whom, and a coach already holding a channel refuses anyone else.
type sessionOpener struct {
	fakePresence
	mu      sync.Mutex
	coaches map[string]string
	// The FTP the last session was opened with: the hub turns a plan's
	// watts into fractions of it.
	ftp int
}

func (o *sessionOpener) OpenSession(channel string, rider protocol.Rider, _, _ string, _ *protocol.ControlRoute, _, _ string, _ []protocol.RsvpRider) (string, string, string) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.ftp = rider.FtpWatts
	// A crew's own session is a new one at every start (docs/SESSIONS.md):
	// several run at once, so nobody holds it.
	if _, crewOwn := protocol.CrewOfPlace(channel); crewOwn {
		o.coaches[channel] = rider.ID
		return "session-in-" + channel, "", ""
	}
	if coach, busy := o.coaches[channel]; busy && coach != rider.ID {
		return "", "conflict", coach + " is coaching a session in this channel — one runs here at a time."
	}
	o.coaches[channel] = rider.ID
	return "session-in-" + channel, "", ""
}

// Starting a plan opens a session of the crew's own (#2440, docs/SESSIONS.md):
// no channel needed, a plan once pinned to a channel opens one all the same,
// two run side by side, and a plan starts once.
func TestStartingACrewPlan(t *testing.T) {
	h := setup(t)
	opener := &sessionOpener{coaches: map[string]string{}}
	h.svc.SetPresence(opener)
	crew, channel := h.crewWithChannel(t)
	cave := store.UUIDString(channel)
	place := protocol.CrewSessionPlace(store.UUIDString(crew.ID), "")

	_, body := h.call(t, "bob", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(10*time.Minute), ""))
	unassigned, _ := body["id"].(string)
	if _, seen := h.crewSchedule(t, "bob", crew)[unassigned]; !seen {
		t.Fatal("the plan is not on the schedule before its start — test proves nothing")
	}
	status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew, "/", unassigned, "/started"), "")
	// With the session's id, so the starter lands on the ride (#2599).
	if status != http.StatusOK || body["sessionId"] != "session-in-"+place {
		t.Fatalf("start: %d %v, want the crew's own session", status, body)
	}
	if coach := opener.coaches[place]; coach != h.userID(t, "bob") {
		t.Errorf("the session opened for %q, want bob", coach)
	}
	// With bob's FTP, so a plan written in watts rides at each rider's own
	// (#4628). It was 0, and everyone rode the planner's watts.
	if opener.ftp != 200 {
		t.Errorf("the session opened with FTP %d, want bob's 200", opener.ftp)
	}
	if status, _ := h.call(t, "bob", http.MethodPost, schedulePath(crew, "/", unassigned, "/started"), ""); status != http.StatusConflict {
		t.Errorf("a second start: %d", status)
	}
	if _, seen := h.crewSchedule(t, "bob", crew)[unassigned]; seen {
		t.Error("a started plan is still offered")
	}

	// Its session cancelled before the count-in (#4562): the hub gives the
	// plan back, and it is offered and starts again.
	if err := h.svc.GiveBackPlan(t.Context(), store.UUIDString(crew.ID), unassigned); err != nil {
		t.Fatalf("give back: %v", err)
	}
	if _, seen := h.crewSchedule(t, "bob", crew)[unassigned]; !seen {
		t.Error("a plan given back is not offered again")
	}
	if status, _ := h.call(t, "bob", http.MethodPost, schedulePath(crew, "/", unassigned, "/started"), ""); status != http.StatusOK {
		t.Errorf("a plan given back does not start again: %d", status)
	}

	// Alice's plan once named Pain Cave: it opens a crew session too, beside
	// bob's, and nothing holds the channel.
	_, body = h.call(t, "alice", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(10*time.Minute), cave))
	pinned, _ := body["id"].(string)
	status, body = h.call(t, "alice", http.MethodPost, schedulePath(crew, "/", pinned, "/started"), "")
	if status != http.StatusOK || body["sessionId"] != "session-in-"+place {
		t.Fatalf("a plan pinned to a channel: %d %v, want the crew's own session", status, body)
	}
	if _, held := opener.coaches[cave]; held {
		t.Error("starting a plan opened a session in its voice channel")
	}
}

// racingOpener is the hub as two Starts at once meet it: each open waits a
// moment for the other, so both have read the plan unstarted before either
// marks it. A crew's own session is a new one at every open.
type racingOpener struct {
	fakePresence
	mu     sync.Mutex
	opened int
	both   chan struct{}
}

func (o *racingOpener) OpenSession(string, protocol.Rider, string, string, *protocol.ControlRoute, string, string, []protocol.RsvpRider) (string, string, string) {
	o.mu.Lock()
	o.opened++
	n := o.opened
	if n == 2 {
		close(o.both)
	}
	o.mu.Unlock()
	select {
	case <-o.both:
	case <-time.After(time.Second):
	}
	return fmt.Sprintf("session-%d", n), "", ""
}

// Two Starts on one plan at once, a double tap or two riders on the
// calendar: one opens the plan's session and the other is told it already
// started. Each used to open a session before either marked the plan, so
// the loser's ran on in the crew's live list with no plan behind it.
func TestTwoStartsAtOnceOpenOneSession(t *testing.T) {
	h := setup(t)
	opener := &racingOpener{both: make(chan struct{})}
	h.svc.SetPresence(opener)
	crew, _ := h.crewWithChannel(t)
	plan := h.planSession(t, "bob", crew, "Openers", time.Now().Add(10*time.Minute), "")

	statuses := make([]int, 2)
	var wg sync.WaitGroup
	for i, who := range []string{"alice", "bob"} {
		wg.Go(func() {
			statuses[i], _ = h.call(t, who, http.MethodPost, schedulePath(crew, "/", plan, "/started"), "")
		})
	}
	wg.Wait()
	slices.Sort(statuses)
	if !slices.Equal(statuses, []int{http.StatusOK, http.StatusConflict}) {
		t.Fatalf("two starts answered %v, want one 200 and one 409", statuses)
	}
	opener.mu.Lock()
	defer opener.mu.Unlock()
	if opener.opened != 1 {
		t.Fatalf("two starts of one plan opened %d sessions, want 1", opener.opened)
	}
}

// refusingOpener is a hub that will not open the session.
type refusingOpener struct{ fakePresence }

func (refusingOpener) OpenSession(string, protocol.Rider, string, string, *protocol.ControlRoute, string, string, []protocol.RsvpRider) (string, string, string) {
	return "", "forbidden", "This server does not ride roads yet, so a session cannot carry one."
}

// A start the hub refuses leaves the plan on the calendar: the plan is
// marked in the transaction its session opens in, and the refusal rolls the
// mark back.
func TestARefusedStartKeepsThePlan(t *testing.T) {
	h := setup(t)
	h.svc.SetPresence(refusingOpener{})
	crew, _ := h.crewWithChannel(t)
	plan := h.planSession(t, "bob", crew, "Openers", time.Now().Add(10*time.Minute), "")
	if status, body := h.call(t, "bob", http.MethodPost, schedulePath(crew, "/", plan, "/started"), ""); status != http.StatusBadRequest || body["error"] != "forbidden" {
		t.Fatalf("a refused start: %d %v, want the hub's refusal", status, body)
	}
	if _, seen := h.crewSchedule(t, "bob", crew)[plan]; !seen {
		t.Error("a refused start took the plan off the calendar")
	}
}

// Home's This week is every crew the rider is in (#325, #2440), with the
// channels they may enter and how many are in (#3689) — counted by the
// Schedule's reach, so a banned rider's yes is not.
func TestMyScheduleIsEveryCrewsPlans(t *testing.T) {
	h := setup(t)
	crew, channel := h.crewWithChannel(t)
	h.join(t, "carol", crew)
	coaches := store.UUIDString(h.channel(t, crew, "voice", "Coaches", true))
	for _, where := range []string{store.UUIDString(channel), coaches} {
		status, body := h.call(t, "alice", http.MethodPost, schedulePath(crew), crewPlanBody(time.Now().Add(time.Hour), where))
		if status != http.StatusCreated {
			t.Fatalf("plan: %d %v", status, body)
		}
		if where != coaches {
			plan, _ := body["id"].(string)
			for _, who := range []string{"bob", "carol"} {
				if status, _ := h.call(t, who, http.MethodPut, schedulePath(crew, "/", plan, "/rsvp"), ""); status != http.StatusNoContent {
					t.Fatalf("%s in: %d", who, status)
				}
			}
		}
	}
	h.banFromCrew(t, crew, "carol")
	_, body := h.call(t, "bob", http.MethodGet, "/api/schedule", "")
	list, _ := body["sessions"].([]any)
	var mine []map[string]any
	for _, item := range list {
		if entry, _ := item.(map[string]any); entry["crewId"] == store.UUIDString(crew.ID) {
			mine = append(mine, entry)
		}
	}
	if len(mine) != 1 || mine[0]["channelName"] != "Pain Cave" || mine[0]["crewName"] != crew.Name {
		t.Fatalf("bob's schedule: %v, want the Pain Cave plan alone, named for the crew", mine)
	}
	if mine[0]["goingCount"] != float64(1) {
		t.Errorf("goingCount %v, want 1: bob in, banned carol not counted", mine[0]["goingCount"])
	}
}
