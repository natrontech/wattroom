package push

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/store/storetest"
	"github.com/natrontech/wattroom/server/internal/testx"
)

// browser is one subscribed browser: its endpoint on the test's push
// service, and the keys it would decrypt with.
type browser struct {
	endpoint string
	key      *ecdh.PrivateKey
	auth     []byte
}

// pushService stands in for FCM or Apple: it records what arrives, by
// endpoint, decrypted the way the browser would, and answers status.
type pushService struct {
	t      *testing.T
	srv    *httptest.Server
	mu     sync.Mutex
	got    map[string][]message
	status int
	keys   map[string]browser
}

func newPushService(t *testing.T) *pushService {
	p := &pushService{t: t, got: map[string][]message{}, status: http.StatusCreated, keys: map[string]browser{}}
	p.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		p.mu.Lock()
		defer p.mu.Unlock()
		b := p.keys[p.srv.URL+r.URL.Path]
		if r.Header.Get("Content-Encoding") != "aes128gcm" || !strings.HasPrefix(r.Header.Get("Authorization"), "vapid t=") {
			t.Errorf("push headers %v", r.Header)
		}
		var msg message
		if err := json.Unmarshal(decrypt(t, body, b.key, b.auth), &msg); err != nil {
			t.Errorf("payload: %v", err)
		}
		p.got[b.endpoint] = append(p.got[b.endpoint], msg)
		w.WriteHeader(p.status)
	}))
	t.Cleanup(p.srv.Close)
	return p
}

func (p *pushService) browser(name string) browser {
	key, _ := ecdh.P256().GenerateKey(rand.Reader)
	auth := make([]byte, 16)
	_, _ = rand.Read(auth)
	b := browser{endpoint: p.srv.URL + "/" + name, key: key, auth: auth}
	p.mu.Lock()
	p.keys[b.endpoint] = b
	p.mu.Unlock()
	return b
}

func (p *pushService) heard(b browser) []message {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.got[b.endpoint]
}

type rig struct {
	t     *testing.T
	st    *store.Store
	svc   *Service
	push  *pushService
	users *testx.Users
	mux   *http.ServeMux
	// Riders with WattRoom in view.
	looking map[string]bool
}

func newRig(t *testing.T, names ...string) *rig {
	t.Helper()
	st := storetest.Open(t)
	users := &testx.Users{ByToken: map[string]db.User{}}
	for _, name := range names {
		u, err := st.Queries.CreateUser(t.Context(), db.CreateUserParams{DisplayName: name, FtpWatts: 200, WeightKg: 75})
		if err != nil {
			t.Fatal(err)
		}
		users.ByToken[name] = u
		t.Cleanup(func() { _, _ = st.Pool.Exec(context.Background(), "delete from users where id = $1", u.ID) })
	}
	public, private := testVAPID(t)
	v, err := parseVAPID(public, private, "https://wattroom.example")
	if err != nil {
		t.Fatal(err)
	}
	r := &rig{t: t, st: st, push: newPushService(t), users: users, mux: http.NewServeMux(), looking: map[string]bool{}}
	r.svc = newService(st, users, slog.New(slog.DiscardHandler), v)
	r.svc.httpc = r.push.srv.Client()
	r.svc.endpointOK = func(endpoint string) bool { return strings.HasPrefix(endpoint, r.push.srv.URL+"/") }
	r.svc.SetLooking(func(id string) bool { return r.looking[id] })
	r.svc.Register(r.mux)
	return r
}

func (r *rig) id(name string) pgtype.UUID { return r.users.ByToken[name].ID }

func (r *rig) call(who, method, body string) (int, map[string]any) {
	r.t.Helper()
	req := httptest.NewRequestWithContext(r.t.Context(), method, "/api/push/subscription", strings.NewReader(body))
	req.Header.Set("X-Test-User", who)
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.mux.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func subscribeBody(b browser, kinds ...string) string {
	raw, _ := json.Marshal(map[string]any{
		"endpoint": b.endpoint,
		"keys":     map[string]string{"p256dh": b64.EncodeToString(b.key.PublicKey().Bytes()), "auth": b64.EncodeToString(b.auth)},
		"kinds":    kinds,
	})
	return string(raw)
}

func (r *rig) subscribe(who string, b browser, kinds ...string) {
	r.t.Helper()
	if status, body := r.call(who, http.MethodPut, subscribeBody(b, kinds...)); status != http.StatusOK {
		r.t.Fatalf("subscribe %s: %d %v", who, status, body)
	}
}

func (r *rig) subscriptions(who string) int {
	var n int
	if err := r.st.Pool.QueryRow(context.Background(),
		"select count(*) from push_subscriptions where user_id = $1", r.id(who)).Scan(&n); err != nil {
		r.t.Fatal(err)
	}
	return n
}

func TestSubscribeRefusesWhatItCannotSendTo(t *testing.T) {
	r := newRig(t, "alice")
	good := r.push.browser("alice")
	for name, body := range map[string]string{
		"an endpoint that is no push service": strings.Replace(subscribeBody(good, KindDM), r.push.srv.URL, "https://evil.example", 1),
		"keys that are no P-256 point":        strings.Replace(subscribeBody(good, KindDM), `"p256dh":"`, `"p256dh":"AAAA`, 1),
		"a kind that does not exist":          subscribeBody(good, "marketing"),
		"a field it does not know":            `{"endpoint":"x","nope":1}`,
	} {
		if status, out := r.call("alice", http.MethodPut, body); status != http.StatusBadRequest {
			t.Errorf("%s: %d %v, want 400", name, status, out)
		}
	}
	for _, route := range testx.MountedRoutes(t) {
		if status, _ := r.call("", route.Method, subscribeBody(good, KindDM)); status != http.StatusUnauthorized {
			t.Errorf("%s signed out: %d, want 401", route, status)
		}
	}
	if n := r.subscriptions("alice"); n != 0 {
		t.Fatalf("%d subscriptions stored from refused requests", n)
	}
}

// A browser is one row: subscribing again rewrites its kinds, turning the
// last switch off deletes it, and so does DELETE.
func TestSubscriptionIsOneRowPerBrowser(t *testing.T) {
	r := newRig(t, "alice")
	b := r.push.browser("alice")
	r.subscribe("alice", b, KindDM, KindDM, KindCall)
	_, out := r.call("alice", http.MethodPut, subscribeBody(b, KindSession))
	if kinds, _ := out["kinds"].([]any); len(kinds) != 1 || kinds[0] != KindSession {
		t.Fatalf("resubscribe answered %v", out)
	}
	if n := r.subscriptions("alice"); n != 1 {
		t.Fatalf("%d rows for one browser, want 1", n)
	}
	r.subscribe("alice", b)
	if n := r.subscriptions("alice"); n != 0 {
		t.Fatalf("no kinds left %d rows, want 0", n)
	}
	r.subscribe("alice", b, KindDM)
	if status, _ := r.call("alice", http.MethodDelete, `{"endpoint":"`+b.endpoint+`"}`); status != http.StatusOK {
		t.Fatalf("unsubscribe: %d", status)
	}
	if n := r.subscriptions("alice"); n != 0 {
		t.Fatalf("after DELETE %d rows, want 0", n)
	}
}

// A message reaches the browsers that asked for messages, says who and
// nothing of what was written, and stays away while the rider is looking.
func TestDirectMessagePush(t *testing.T) {
	r := newRig(t, "alice", "bob")
	phone, desk := r.push.browser("phone"), r.push.browser("desk")
	r.subscribe("alice", phone, KindDM)
	r.subscribe("alice", desk, KindSession)
	bob := store.UUIDString(r.id("bob"))

	r.svc.directMessage(t.Context(), r.id("alice"), r.id("bob"), "bob", false)
	want := message{Title: "bob", Body: "sent you a message", URL: "/messages/dm/" + bob, Tag: "dm-" + bob}
	if got := r.push.heard(phone); len(got) != 1 || got[0] != want {
		t.Fatalf("the phone heard %+v, want %+v", got, want)
	}
	if got := r.push.heard(desk); len(got) != 0 {
		t.Fatalf("a browser that asked only for sessions heard %+v", got)
	}

	r.looking[store.UUIDString(r.id("alice"))] = true
	r.svc.directMessage(t.Context(), r.id("alice"), r.id("bob"), "bob", true)
	if got := r.push.heard(phone); len(got) != 1 {
		t.Fatalf("pushed while alice was looking: %+v", got)
	}
}

// A push service saying the browser is gone deletes the subscription.
func TestGoneSubscriptionIsDeleted(t *testing.T) {
	for _, status := range []int{http.StatusNotFound, http.StatusGone} {
		r := newRig(t, "alice", "bob")
		r.subscribe("alice", r.push.browser("phone"), KindDM)
		r.push.status = status
		r.svc.directMessage(t.Context(), r.id("alice"), r.id("bob"), "bob", false)
		if n := r.subscriptions("alice"); n != 0 {
			t.Fatalf("after a %d the subscription stayed", status)
		}
	}
}

// Ten minutes before a plan: whoever planned it and whoever said they are
// going, once, naming the crew and never the workout.
func TestSessionPushReachesThePlannerAndWhoIsGoing(t *testing.T) {
	r := newRig(t, "alice", "bob", "cara", "dan")
	crew := testx.Crew(t, r.st, "Thursday Crew", r.id("alice"), r.id("bob"), r.id("cara"), r.id("dan"))
	browsers := map[string]browser{}
	for _, name := range []string{"alice", "bob", "cara", "dan"} {
		browsers[name] = r.push.browser(name)
		r.subscribe(name, browsers[name], KindSession)
	}
	plan, err := r.st.Queries.CreateCrewPlan(t.Context(), db.CreateCrewPlanParams{
		CrewID: crew, WorkoutName: "A route's name", WorkoutJson: []byte(`{"name":"Openers","steps":[{"type":"steady","seconds":600,"target":0.75}]}`),
		StartsAt: pgtype.Timestamptz{Time: time.Now().Add(5 * time.Minute), Valid: true}, CreatedBy: r.id("alice"),
	})
	if err != nil {
		t.Fatal(err)
	}
	for name, going := range map[string]bool{"bob": true, "cara": false} {
		if err := r.st.Queries.SetRsvp(t.Context(), db.SetRsvpParams{SessionID: plan.ID, UserID: r.id(name), Going: going}); err != nil {
			t.Fatal(err)
		}
	}

	r.svc.sessionsDue(t.Context())
	r.svc.sessionsDue(t.Context())
	for name, want := range map[string]int{"alice": 1, "bob": 1, "cara": 0, "dan": 0} {
		got := r.push.heard(browsers[name])
		if len(got) != want {
			t.Errorf("%s heard %d pushes, want %d", name, len(got), want)
			continue
		}
		if want == 1 && (got[0].Title != "Thursday Crew" || !strings.HasPrefix(got[0].Body, "Your session starts in ") ||
			strings.Contains(got[0].Body, "route")) {
			t.Errorf("%s heard %+v", name, got[0])
		}
	}

	// A moved plan pushes again before its new start (#1639's rule).
	if _, err := r.st.Queries.MoveCrewPlan(t.Context(), db.MoveCrewPlanParams{
		ID: plan.ID, CrewID: crew, StartsAt: pgtype.Timestamptz{Time: time.Now().Add(8 * time.Minute), Valid: true},
	}); err != nil {
		t.Fatal(err)
	}
	r.svc.sessionsDue(t.Context())
	if got := r.push.heard(browsers["bob"]); len(got) != 2 {
		t.Errorf("after the move bob heard %d pushes, want 2", len(got))
	}
}

// A call reaches who may enter the channel, not the rider who opened it,
// and once in the window however often the call empties and fills.
func TestCallPushReachesWhoMayEnterOnce(t *testing.T) {
	r := newRig(t, "alice", "bob", "cara")
	crew := testx.Crew(t, r.st, "Thursday Crew", r.id("alice"), r.id("bob"), r.id("cara"))
	channel := testx.Voice(t, r.st, crew, "Pain Cave", true, r.id("bob"))
	browsers := map[string]browser{}
	for _, name := range []string{"alice", "bob", "cara"} {
		browsers[name] = r.push.browser(name)
		r.subscribe(name, browsers[name], KindCall)
	}

	alice := store.UUIDString(r.id("alice"))
	r.svc.callStarted(t.Context(), channel, alice, "alice")
	r.svc.callStarted(t.Context(), channel, alice, "alice")
	got := r.push.heard(browsers["bob"])
	want := message{Title: "Thursday Crew", Body: "alice started a call in Pain Cave",
		URL: "/crew/" + store.UUIDString(crew) + "/v/" + channel, Tag: "call-" + channel}
	if len(got) != 1 || got[0] != want {
		t.Fatalf("bob heard %+v, want once %+v", got, want)
	}
	for _, name := range []string{"alice", "cara"} {
		if got := r.push.heard(browsers[name]); len(got) != 0 {
			t.Errorf("%s heard %+v", name, got)
		}
	}
}

// The window counts riders, not browsers: a call rings on a rider's phone and
// on their desk. A call they were looking at rang nowhere, so it does not keep
// the next one quiet.
func TestCallPushRingsEveryBrowserOfARider(t *testing.T) {
	r := newRig(t, "alice", "bob")
	crew := testx.Crew(t, r.st, "Thursday Crew", r.id("alice"), r.id("bob"))
	channel := testx.Voice(t, r.st, crew, "Pain Cave", false)
	phone, desk := r.push.browser("phone"), r.push.browser("desk")
	r.subscribe("bob", phone, KindCall)
	r.subscribe("bob", desk, KindCall)
	alice, bob := store.UUIDString(r.id("alice")), store.UUIDString(r.id("bob"))

	for _, step := range []struct {
		what    string
		looking bool
		want    int
	}{
		{"a call while bob has WattRoom in view", true, 0},
		{"a call once WattRoom is closed", false, 1},
		{"the same call filling again", false, 1},
	} {
		r.looking[bob] = step.looking
		r.svc.callStarted(t.Context(), channel, alice, "alice")
		for name, b := range map[string]browser{"phone": phone, "desk": desk} {
			if got := len(r.push.heard(b)); got != step.want {
				t.Errorf("%s: the %s heard %d, want %d", step.what, name, got, step.want)
			}
		}
	}
}
