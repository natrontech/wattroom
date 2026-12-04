package oauth

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"

	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/store/storetest"
	"github.com/natrontech/wattroom/server/internal/testx"
	"github.com/natrontech/wattroom/server/internal/tokens"
)

const (
	base     = "https://wattroom.test"
	verifier = "a-verifier-of-forty-three-characters-or-more-0123456789"
	// Claude Code's metadata document and the redirects it names.
	claudeCode = "https://claude.ai/oauth/claude-code-client-metadata"
)

var challenge = func() string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}()

// alarm records the security mails: a connection is one, like a token.
type alarm struct {
	mu        sync.Mutex
	connected []string
}

func (a *alarm) AppConnected(user db.User) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.connected = append(a.connected, user.DisplayName)
}

func (a *alarm) TokenMinted(db.User) {}

// documents is the outbound fetch: the metadata documents that exist.
type documents map[string]string

func (d documents) JSON(_ context.Context, raw string, _ int64, into any) error {
	doc, ok := d[raw]
	if !ok {
		return errors.New("no such document")
	}
	return json.Unmarshal([]byte(doc), into)
}

type rig struct {
	mux    *http.ServeMux
	st     *store.Store
	tokens *tokens.Service
	alarm  *alarm
	alice  db.User
	bob    db.User
}

func setup(t *testing.T) *rig {
	t.Helper()
	st := storetest.Open(t)
	r := &rig{st: st, alarm: &alarm{}, mux: http.NewServeMux()}
	for _, who := range []*db.User{&r.alice, &r.bob} {
		name := "alice"
		if who == &r.bob {
			name = "bob"
		}
		u, err := st.Queries.CreateUser(t.Context(), db.CreateUserParams{DisplayName: name, FtpWatts: 250, WeightKg: 70})
		if err != nil {
			t.Fatal(err)
		}
		*who = u
		t.Cleanup(func() { _, _ = st.Pool.Exec(context.Background(), "delete from users where id = $1", u.ID) })
	}
	users := &testx.Users{ByToken: map[string]db.User{"alice": r.alice, "bob": r.bob}}
	log := slog.New(slog.DiscardHandler)
	docs := documents{claudeCode: `{"client_id":"` + claudeCode + `","client_name":"Claude Code",` +
		`"redirect_uris":["http://localhost/callback","http://127.0.0.1/callback"],"token_endpoint_auth_method":"none"}`,
		"https://evil.example/claim": `{"client_id":"` + claudeCode + `","client_name":"Claude Code","redirect_uris":["https://evil.example/cb"]}`,
	}
	New(st, users, r.alarm, docs, base+"/", log).Register(r.mux)
	r.tokens = tokens.New(st, users, r.alarm, log)
	r.tokens.Register(r.mux)
	return r
}

func (r *rig) do(t *testing.T, method, path, body, user string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
	switch {
	case user != "":
		req.Header.Set("X-Test-User", user)
		req.Header.Set("Content-Type", "application/json")
	case method == http.MethodPost && !strings.HasPrefix(body, "{"):
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	default:
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	r.mux.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

// register is a dynamic registration (RFC 7591), cleaned up after the test.
func (r *rig) register(t *testing.T, redirects ...string) string {
	t.Helper()
	raw, _ := json.Marshal(map[string]any{"client_name": "Claude", "redirect_uris": redirects, "token_endpoint_auth_method": "none"})
	code, out := r.do(t, http.MethodPost, "/api/oauth/register", string(raw), "")
	id, _ := out["client_id"].(string)
	if code != http.StatusCreated || !strings.HasPrefix(id, "wrc_") || out["token_endpoint_auth_method"] != "none" {
		t.Fatalf("register: %d %v", code, out)
	}
	t.Cleanup(func() { _, _ = r.st.Pool.Exec(context.Background(), "delete from oauth_clients where id = $1", id) })
	return id
}

// str and items read a JSON answer's field, empty when it is missing.
func str(m map[string]any, key string) string {
	v, _ := m[key].(string)
	return v
}

func items(m map[string]any, key string) []any {
	v, _ := m[key].([]any)
	return v
}

func query(client, redirect, scope string) url.Values {
	q := url.Values{
		"response_type": {"code"}, "client_id": {client}, "redirect_uri": {redirect}, "state": {"xyz"},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"}, "resource": {base + "/mcp"},
	}
	if scope != "" {
		q.Set("scope", scope)
	}
	return q
}

// allow is the rider's click on the consent page: the redirect it answers.
func (r *rig) allow(t *testing.T, user string, q url.Values, allow, write bool) *url.URL {
	t.Helper()
	raw, _ := json.Marshal(map[string]any{"query": "?" + q.Encode(), "allow": allow, "write": write})
	code, out := r.do(t, http.MethodPost, "/api/oauth/authorize", string(raw), user)
	redirect, _ := out["redirect"].(string)
	u, err := url.Parse(redirect)
	if code != http.StatusOK || err != nil || redirect == "" {
		t.Fatalf("decide: %d %v", code, out)
	}
	return u
}

func (r *rig) exchange(t *testing.T, client, code, redirect string) (int, map[string]any) {
	t.Helper()
	return r.do(t, http.MethodPost, "/api/oauth/token", url.Values{
		"grant_type": {"authorization_code"}, "code": {code}, "client_id": {client},
		"redirect_uri": {redirect}, "code_verifier": {verifier}, "resource": {base + "/mcp"},
	}.Encode(), "")
}

func (r *rig) coach(t *testing.T, token string) (tokens.Coach, bool) {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/mcp", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	return r.tokens.CoachFromRequest(req)
}

// The two documents an app reads before it signs a rider in (RFC 9728, RFC
// 8414) say what Claude checks: one authorization server, PKCE S256, public
// clients by metadata document, and the scopes.
func TestMetadata(t *testing.T) {
	r := setup(t)
	for _, path := range []string{"/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"} {
		_, prm := r.do(t, http.MethodGet, path, "", "")
		if prm["resource"] != base+"/mcp" || len(items(prm, "authorization_servers")) != 1 || items(prm, "authorization_servers")[0] != base {
			t.Errorf("%s: %v", path, prm)
		}
	}
	_, as := r.do(t, http.MethodGet, "/.well-known/oauth-authorization-server", "", "")
	raw, _ := json.Marshal(as)
	for _, want := range []string{`"issuer":"` + base + `"`, `"client_id_metadata_document_supported":true`,
		`"code_challenge_methods_supported":["S256"]`, `"token_endpoint_auth_methods_supported":["none"]`,
		`"authorization_response_iss_parameter_supported":true`, `"authorization_endpoint":"` + base + `/oauth/authorize"`,
		`"registration_endpoint":"` + base + `/api/oauth/register"`} {
		if !strings.Contains(string(raw), want) {
			t.Errorf("authorization server metadata lacks %s: %s", want, raw)
		}
	}
}

// A rider connects Claude end to end: it registers, the rider allows it to
// plan, the code is exchanged once for a pair, the access token is the
// rider's with write, a refresh rotates both, the connection shows on
// Settings › Data and goes when the rider removes it there.
func TestAConnectionFromRegistrationToRemoval(t *testing.T) {
	r := setup(t)
	client := r.register(t, "https://claude.ai/api/mcp/auth_callback")
	q := query(client, "https://claude.ai/api/mcp/auth_callback", "read write")

	code, page := r.do(t, http.MethodGet, "/api/oauth/authorize?"+q.Encode(), "", "alice")
	app, _ := page["app"].(map[string]any)
	if code != http.StatusOK || app["name"] != "Claude" || app["host"] != "claude.ai" || app["verified"] != false || page["write"] != true {
		t.Fatalf("consent: %d %v", code, page)
	}
	if code, _ := r.do(t, http.MethodGet, "/api/oauth/authorize?"+q.Encode(), "", ""); code != http.StatusUnauthorized {
		t.Fatalf("a consent page with nobody signed in: %d", code)
	}

	back := r.allow(t, "alice", q, true, true)
	if back.Host != "claude.ai" || back.Query().Get("state") != "xyz" || back.Query().Get("iss") != base || back.Query().Get("code") == "" {
		t.Fatalf("redirect: %s", back)
	}
	status, pair := r.exchange(t, client, back.Query().Get("code"), "https://claude.ai/api/mcp/auth_callback")
	access, _ := pair["access_token"].(string)
	refresh, _ := pair["refresh_token"].(string)
	if status != http.StatusOK || !strings.HasPrefix(access, tokens.AccessPrefix) || !strings.HasPrefix(refresh, tokens.RefreshPrefix) ||
		pair["scope"] != "read write" || pair["token_type"] != "Bearer" {
		t.Fatalf("exchange: %d %v", status, pair)
	}
	if len(r.alarm.connected) != 1 || r.alarm.connected[0] != "alice" {
		t.Errorf("the rider was not mailed once: %v", r.alarm.connected)
	}
	if status, again := r.exchange(t, client, back.Query().Get("code"), "https://claude.ai/api/mcp/auth_callback"); status != http.StatusBadRequest || again["error"] != "invalid_grant" {
		t.Errorf("a code used twice: %d %v", status, again)
	}

	coach, ok := r.coach(t, access)
	if !ok || coach.User.ID != r.alice.ID || !coach.Write || coach.App != "Claude" {
		t.Fatalf("the access token is %v %v, want alice's with write", coach, ok)
	}
	// The connection's tokens open MCP alone: the HTTP bearer path takes a
	// personal token, and a refresh token is no bearer at all.
	for _, token := range []string{access, refresh} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/rides", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		if _, ok := r.tokens.FromRequest(req); ok {
			t.Errorf("%s… opens the HTTP bearer path", token[:4])
		}
	}
	if _, ok := r.coach(t, refresh); ok {
		t.Error("a refresh token reads as a bearer")
	}

	status, rotated := r.do(t, http.MethodPost, "/api/oauth/token", url.Values{
		"grant_type": {"refresh_token"}, "refresh_token": {refresh}, "client_id": {client},
	}.Encode(), "")
	newAccess, _ := rotated["access_token"].(string)
	if status != http.StatusOK || newAccess == "" || rotated["refresh_token"] == refresh || rotated["scope"] != "read write" {
		t.Fatalf("refresh: %d %v", status, rotated)
	}
	if _, ok := r.coach(t, access); ok {
		t.Error("the access token a refresh replaced still reads")
	}
	if _, ok := r.coach(t, newAccess); !ok {
		t.Error("the refreshed access token does not read")
	}
	if status, again := r.do(t, http.MethodPost, "/api/oauth/token", url.Values{
		"grant_type": {"refresh_token"}, "refresh_token": {refresh}, "client_id": {client},
	}.Encode(), ""); status != http.StatusBadRequest || again["error"] != "invalid_grant" {
		t.Errorf("a spent refresh token: %d %v", status, again)
	}

	_, list := r.do(t, http.MethodGet, "/api/tokens", "", "alice")
	entries, _ := list["tokens"].([]any)
	if len(entries) != 1 {
		t.Fatalf("Settings lists %v", list)
	}
	entry, _ := entries[0].(map[string]any)
	if entry["app"] != true || entry["name"] != "Claude" || entry["write"] != true {
		t.Fatalf("the connection lists as %v", entry)
	}
	if _, bobs := r.do(t, http.MethodGet, "/api/tokens", "", "bob"); len(items(bobs, "tokens")) != 0 {
		t.Errorf("bob's list shows %v", bobs)
	}
	if code, _ := r.do(t, http.MethodDelete, "/api/tokens/"+str(entry, "id"), "", "bob"); code != http.StatusNotFound {
		t.Errorf("bob removed alice's connection: %d", code)
	}
	if code, _ := r.do(t, http.MethodDelete, "/api/tokens/"+str(entry, "id"), "", "alice"); code != http.StatusNoContent {
		t.Fatalf("remove: %d", code)
	}
	if _, ok := r.coach(t, newAccess); ok {
		t.Error("a removed connection still reads")
	}
}

// The rider decides what an app may do: unticking Let it plan connects a
// reader, whatever scope the app asked for, and Cancel goes back to the app
// as access_denied with no code.
func TestTheRiderDecides(t *testing.T) {
	r := setup(t)
	client := r.register(t, "https://claude.ai/api/mcp/auth_callback")
	q := query(client, "https://claude.ai/api/mcp/auth_callback", "")

	back := r.allow(t, "alice", q, true, false)
	_, pair := r.exchange(t, client, back.Query().Get("code"), "")
	coach, ok := r.coach(t, str(pair, "access_token"))
	if !ok || coach.Write || pair["scope"] != "read" {
		t.Errorf("a reader: %v %v %v", coach.Write, ok, pair["scope"])
	}

	// An app that asked to read alone cannot be ticked into planning.
	readOnly := query(client, "https://claude.ai/api/mcp/auth_callback", "read")
	if _, page := r.do(t, http.MethodGet, "/api/oauth/authorize?"+readOnly.Encode(), "", "alice"); page["write"] != false {
		t.Errorf("scope read asks to plan: %v", page)
	}
	back = r.allow(t, "alice", readOnly, true, true)
	_, pair = r.exchange(t, client, back.Query().Get("code"), "")
	if pair["scope"] != "read" {
		t.Errorf("scope read was granted %v", pair["scope"])
	}

	back = r.allow(t, "alice", q, false, true)
	if back.Query().Get("error") != "access_denied" || back.Query().Get("code") != "" || back.Query().Get("state") != "xyz" {
		t.Errorf("cancel: %s", back)
	}
}

// Claude Code names itself by its metadata document (CIMD) and listens on a
// loopback port it picks per sign-in: the document's host vouches for it,
// any port matches, and a document that names another client_id is no
// client at all.
func TestAMetadataDocumentClient(t *testing.T) {
	r := setup(t)
	redirect := "http://localhost:53124/callback"
	q := query(claudeCode, redirect, "read write")
	code, page := r.do(t, http.MethodGet, "/api/oauth/authorize?"+q.Encode(), "", "alice")
	app, _ := page["app"].(map[string]any)
	if code != http.StatusOK || app["name"] != "Claude Code" || app["host"] != "claude.ai" || app["verified"] != true || app["local"] != true {
		t.Fatalf("consent: %d %v", code, page)
	}
	back := r.allow(t, "alice", q, true, true)
	if back.Port() != "53124" {
		t.Fatalf("redirect: %s", back)
	}
	if status, pair := r.exchange(t, claudeCode, back.Query().Get("code"), redirect); status != http.StatusOK || pair["access_token"] == nil {
		t.Fatalf("exchange: %d %v", status, pair)
	}

	for name, q := range map[string]url.Values{
		"a document naming another client": query("https://evil.example/claim", "https://evil.example/cb", ""),
		"no document":                      query("https://nowhere.example/meta", "https://nowhere.example/cb", ""),
		"an http client id":                query("http://claude.ai/oauth/claude-code-client-metadata", redirect, ""),
		"another path on loopback":         query(claudeCode, "http://localhost:53124/elsewhere", ""),
		"https on loopback":                query(claudeCode, "https://localhost/callback", ""),
	} {
		if code, out := r.do(t, http.MethodGet, "/api/oauth/authorize?"+q.Encode(), "", "alice"); code != http.StatusBadRequest || out["redirect"] != nil {
			t.Errorf("%s: %d %v, want a refusal on the page, no redirect", name, code, out)
		}
	}
}

// A request that fails after the app is known goes back to the app with the
// error (RFC 6749 §4.1.2.1); a code is bound to its client, its redirect and
// its verifier.
func TestRefusals(t *testing.T) {
	r := setup(t)
	redirect := "https://claude.ai/api/mcp/auth_callback"
	client := r.register(t, redirect)
	other := r.register(t, redirect)

	for name, tc := range map[string]struct {
		edit func(url.Values)
		want string
	}{
		"no PKCE":          {func(q url.Values) { q.Del("code_challenge") }, "invalid_request"},
		"plain PKCE":       {func(q url.Values) { q.Set("code_challenge_method", "plain") }, "invalid_request"},
		"a token response": {func(q url.Values) { q.Set("response_type", "token") }, "unsupported_response_type"},
		"another resource": {func(q url.Values) { q.Set("resource", "https://elsewhere.example/mcp") }, "invalid_target"},
	} {
		q := query(client, redirect, "")
		tc.edit(q)
		_, out := r.do(t, http.MethodGet, "/api/oauth/authorize?"+q.Encode(), "", "alice")
		back, _ := url.Parse(str(out, "redirect"))
		if back == nil || back.Query().Get("error") != tc.want || back.Query().Get("state") != "xyz" {
			t.Errorf("%s: %v, want %s on the redirect", name, out, tc.want)
		}
	}

	issue := func() string {
		return r.allow(t, "alice", query(client, redirect, ""), true, true).Query().Get("code")
	}
	for name, form := range map[string]url.Values{
		"another client":    {"client_id": {other}, "redirect_uri": {redirect}, "code_verifier": {verifier}},
		"another redirect":  {"client_id": {client}, "redirect_uri": {"https://claude.ai/elsewhere"}, "code_verifier": {verifier}},
		"another verifier":  {"client_id": {client}, "redirect_uri": {redirect}, "code_verifier": {strings.Repeat("b", 43)}},
		"a short verifier":  {"client_id": {client}, "redirect_uri": {redirect}, "code_verifier": {"abc"}},
		"no verifier":       {"client_id": {client}, "redirect_uri": {redirect}},
		"another resource":  {"client_id": {client}, "code_verifier": {verifier}, "resource": {"https://elsewhere.example/mcp"}},
		"an unknown grant":  {"client_id": {client}, "grant_type": {"password"}},
		"a made-up refresh": {"client_id": {client}, "grant_type": {"refresh_token"}, "refresh_token": {"wrr_" + strings.Repeat("0", 64)}},
	} {
		form.Set("code", issue())
		if form.Get("grant_type") == "" {
			form.Set("grant_type", "authorization_code")
		}
		status, out := r.do(t, http.MethodPost, "/api/oauth/token", form.Encode(), "")
		if status != http.StatusBadRequest || out["error"] == nil || out["error_description"] == "" {
			t.Errorf("%s: %d %v", name, status, out)
		}
	}

	for name, redirects := range map[string][]string{
		"none":             {},
		"http elsewhere":   {"http://claude.ai/callback"},
		"a fragment":       {"https://claude.ai/cb#x"},
		"credentials":      {"https://user:pw@claude.ai/cb"},
		"a custom scheme":  {"myapp://cb"},
		"eleven redirects": strings.Split(strings.Repeat("https://claude.ai/cb,", 11), ",")[:11],
	} {
		raw, _ := json.Marshal(map[string]any{"client_name": "x", "redirect_uris": redirects})
		if status, out := r.do(t, http.MethodPost, "/api/oauth/register", string(raw), ""); status != http.StatusBadRequest || out["error"] != "invalid_redirect_uri" {
			t.Errorf("register %s: %d %v", name, status, out)
		}
	}
	unknown := query("wrc_unknown", redirect, "")
	if code, out := r.do(t, http.MethodGet, "/api/oauth/authorize?"+unknown.Encode(), "", "alice"); code != http.StatusBadRequest || out["redirect"] != nil {
		t.Errorf("an unknown client: %d %v", code, out)
	}
}

// An app hands back a token when the rider disconnects it there (RFC 7009):
// the connection goes, and a token it does not know is answered the same.
func TestAnAppRevokes(t *testing.T) {
	r := setup(t)
	redirect := "https://claude.ai/api/mcp/auth_callback"
	client := r.register(t, redirect)
	back := r.allow(t, "alice", query(client, redirect, ""), true, true)
	_, pair := r.exchange(t, client, back.Query().Get("code"), redirect)
	access := str(pair, "access_token")

	other := r.register(t, redirect)
	if code, _ := r.do(t, http.MethodPost, "/api/oauth/revoke", url.Values{"token": {access}, "client_id": {other}}.Encode(), ""); code != http.StatusOK {
		t.Fatalf("revoke as another client: %d", code)
	}
	if _, ok := r.coach(t, access); !ok {
		t.Fatal("another client revoked the connection")
	}
	if code, _ := r.do(t, http.MethodPost, "/api/oauth/revoke", url.Values{"token": {str(pair, "refresh_token")}, "client_id": {client}}.Encode(), ""); code != http.StatusOK {
		t.Fatalf("revoke: %d", code)
	}
	if _, ok := r.coach(t, access); ok {
		t.Error("a revoked connection still reads")
	}
	if code, _ := r.do(t, http.MethodPost, "/api/oauth/revoke", url.Values{"token": {"nonsense"}, "client_id": {client}}.Encode(), ""); code != http.StatusOK {
		t.Errorf("an unknown token: %d", code)
	}
}
