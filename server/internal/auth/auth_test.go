package auth

import (
	"context"
	"encoding/base64"
	"errors"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/oauth2"

	"encoding/json"
	"log/slog"

	"github.com/natrontech/wattroom/server/internal/avatars"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/secrets"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/store/storetest"
	"github.com/natrontech/wattroom/server/internal/testx"
)

func testService(t *testing.T) *Service {
	t.Helper()
	return testServiceWithPictures(t, &providerPicture{data: tinyPNG})
}

// testServiceWithPictures is testService with the sign-in-picture mirror's
// outbound fetch under the test's control (#2078).
func testServiceWithPictures(t *testing.T, pictures *providerPicture) *Service {
	t.Helper()
	st := storetest.Open(t)
	log := slog.New(slog.DiscardHandler)
	// nil cipher: no case here keeps a provider's tokens, and the sealed path
	// has its own tests in internal/strava (#697).
	return New(st, log, "http://localhost:8080", false, nil, avatars.New(st, pictures, log))
}

// providerPicture stands in for a sign-in provider's picture host. The real
// fetch is unfurl.Fetcher and has its own tests; what these cases are about is
// what the sign-in does with what comes back — and that no test in this
// package reaches the network to find out.
type providerPicture struct {
	data []byte
	err  error
	// Every URL it was asked for, in order: the point of the mirror is that
	// this list is short and that nothing but a sign-in puts anything on it.
	asked []string
}

func (p *providerPicture) Image(_ context.Context, url string, _ int64) ([]byte, string, error) {
	p.asked = append(p.asked, url)
	if p.err != nil {
		return nil, "", p.err
	}
	return p.data, http.DetectContentType(p.data), nil
}

func testUser(t *testing.T, s *Service) db.User {
	t.Helper()
	user, err := s.store.Queries.CreateUser(t.Context(), db.CreateUserParams{
		DisplayName: "auth-test", FtpWatts: 200, WeightKg: 75,
	})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(), "delete from users where id = $1", user.ID)
	})
	return user
}

func TestSessionRoundTrip(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)

	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	if err := s.startSession(rec, req, user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	cookies := rec.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != sessionCookie {
		t.Fatalf("expected one session cookie, got %v", cookies)
	}
	// Only the hash may be stored: the cookie value itself must not appear in the DB.
	var count int
	err := s.store.Pool.QueryRow(context.Background(),
		"select count(*) from sessions where token_hash = $1", hash(cookies[0].Value)).Scan(&count)
	if err != nil || count != 1 {
		t.Fatalf("hashed session row not found (err %v, count %d)", err, count)
	}

	authed := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
	authed.AddCookie(cookies[0])
	got, ok := s.User(authed)
	if !ok || got.DisplayName != "auth-test" {
		t.Fatalf("session did not resolve to its user (ok=%v)", ok)
	}

	// Logout revokes server-side: the same cookie must stop working.
	logout := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/logout", nil)
	logout.AddCookie(cookies[0])
	s.handleLogout(httptest.NewRecorder(), logout)
	if _, ok := s.User(authed); ok {
		t.Fatalf("session survived logout — revocation is broken")
	}
}

// The query behind the daily sweep (#673) had no test at all — sessions were
// written on every sign-in and never deleted. This pins the one thing that
// matters: an expired row is gone, a live one is untouched.
func TestExpiredSessionsAreSwept(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)

	expired := db.CreateSessionParams{
		TokenHash: hash(testx.Slug("expired-token")),
		UserID:    user.ID,
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(-time.Hour), Valid: true},
	}
	live := db.CreateSessionParams{
		TokenHash: hash(testx.Slug("live-token")),
		UserID:    user.ID,
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(sessionTTL), Valid: true},
	}
	for _, p := range []db.CreateSessionParams{expired, live} {
		if err := s.store.Queries.CreateSession(t.Context(), p); err != nil {
			t.Fatalf("create session: %v", err)
		}
	}

	if _, err := s.store.Queries.DeleteExpiredSessions(t.Context()); err != nil {
		t.Fatalf("delete expired sessions: %v", err)
	}

	var count int
	err := s.store.Pool.QueryRow(context.Background(),
		"select count(*) from sessions where token_hash = $1", expired.TokenHash).Scan(&count)
	if err != nil || count != 0 {
		t.Fatalf("expired session survived the sweep (err %v, count %d)", err, count)
	}
	err = s.store.Pool.QueryRow(context.Background(),
		"select count(*) from sessions where token_hash = $1", live.TokenHash).Scan(&count)
	if err != nil || count != 1 {
		t.Fatalf("live session was swept too (err %v, count %d)", err, count)
	}
}

func TestUpdateMeRejectsJunk(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)
	rec := httptest.NewRecorder()
	if err := s.startSession(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	cookie := rec.Result().Cookies()[0]

	for name, body := range map[string]string{
		"ftp":     `{"displayName":"x","ftpWatts":9000,"weightKg":80}`,
		"weight":  `{"displayName":"x","ftpWatts":250,"weightKg":5}`,
		"name":    `{"displayName":"","ftpWatts":250,"weightKg":80}`,
		"unknown": `{"displayName":"x","ftpWatts":250,"weightKg":80,"admin":true}`,
		"email":   `{"displayName":"x","ftpWatts":250,"weightKg":80,"email":"not-an-address"}`,
		"lthr":    `{"displayName":"x","ftpWatts":250,"weightKg":80,"lthr":300}`,
	} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me", strings.NewReader(body))
		req.AddCookie(cookie)
		w := httptest.NewRecorder()
		s.handleUpdateMe(w, req)
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: expected 400, got %d", name, w.Code)
		}
	}
	// A number past the column's size is out of range, and says so.
	for _, typed := range []string{"70000", "1e300", "-70000"} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me",
			strings.NewReader(`{"displayName":"x","ftpWatts":250,"weightKg":`+typed+`}`))
		req.AddCookie(cookie)
		w := httptest.NewRecorder()
		s.handleUpdateMe(w, req)
		if !strings.Contains(w.Body.String(), `"field":"weightKg"`) {
			t.Errorf("weight %s: %s", typed, w.Body.String())
		}
	}
}

func TestUpdateMeEmailNotify(t *testing.T) {
	s := testService(t)
	s.SetMailer(&fakeMailer{})
	user := testUser(t, s)
	rec := httptest.NewRecorder()
	if err := s.startSession(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	cookie := rec.Result().Cookies()[0]
	patch := func(body string) db.User {
		t.Helper()
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me", strings.NewReader(body))
		req.AddCookie(cookie)
		w := httptest.NewRecorder()
		s.handleUpdateMe(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("patch %s = %d: %s", body, w.Code, w.Body.String())
		}
		u, err := s.store.Queries.GetUser(t.Context(), user.ID)
		if err != nil {
			t.Fatalf("re-read user: %v", err)
		}
		return u
	}

	// The address lands as *pending* now (#781): PATCH never writes `email`,
	// only the confirmation does. The opt-in survives the wait, because a
	// null address sends nothing either way.
	u := patch(`{"displayName":"x","ftpWatts":250,"weightKg":80,"email":"a@example.test","notifyPlanned":true}`)
	if u.Email != nil {
		t.Fatalf("patch wrote the address without a confirmation: %+v", u)
	}
	if u.EmailPending == nil || *u.EmailPending != "a@example.test" || !u.NotifyPlanned {
		t.Fatalf("email opt-in did not persist: %+v", u)
	}
	// A patch that omits both keeps them — clients predating the fields
	// must not wipe the setting.
	u = patch(`{"displayName":"x","ftpWatts":250,"weightKg":80}`)
	if u.EmailPending == nil || !u.NotifyPlanned {
		t.Fatalf("absent fields wiped the setting: %+v", u)
	}
	// Clearing takes the pending address and the opt-in with it.
	u = patch(`{"displayName":"x","ftpWatts":250,"weightKg":80,"email":""}`)
	if u.Email != nil || u.EmailPending != nil || u.NotifyPlanned {
		t.Fatalf("clearing left something behind: %+v", u)
	}
}

// The web store replaces its whole `me` with the PATCH response, so it must
// carry everything GET /api/me does — providers vanishing on save was #261.
func TestUpdateMeResponseCarriesProviders(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)
	if err := s.store.Queries.CreateIdentity(t.Context(), db.CreateIdentityParams{
		Provider: "github", ProviderUserID: "update-me-test", UserID: user.ID,
	}); err != nil {
		t.Fatalf("create identity: %v", err)
	}
	rec := httptest.NewRecorder()
	if err := s.startSession(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me",
		strings.NewReader(`{"displayName":"x","ftpWatts":250,"weightKg":80}`))
	req.AddCookie(rec.Result().Cookies()[0])
	w := httptest.NewRecorder()
	s.handleUpdateMe(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("patch = %d: %s", w.Code, w.Body.String())
	}
	var got meResponse
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(got.Providers) != 1 || got.Providers[0] != "github" {
		t.Fatalf("PATCH response lost providers: %+v", got.Providers)
	}
}

// The paths below never touch the database, so they run everywhere.

func bareService() *Service {
	return &Service{log: slog.New(slog.DiscardHandler), providers: map[string]provider{}, secure: false}
}

// Appearance follows the account (#326): the choice round-trips, "" is kept
// as "the default, chosen" (not null), junk is refused, and no cookie is 401.
func TestUpdateAppearance(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)
	rec := httptest.NewRecorder()
	if err := s.startSession(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	cookie := rec.Result().Cookies()[0]
	patch := func(body string) (int, meResponse) {
		t.Helper()
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me/appearance", strings.NewReader(body))
		req.AddCookie(cookie)
		w := httptest.NewRecorder()
		s.handleUpdateAppearance(w, req)
		var got meResponse
		_ = json.NewDecoder(w.Body).Decode(&got)
		return w.Code, got
	}

	code, got := patch(`{"accentPalette":"{\"kind\":\"preset\",\"identity\":\"tron\"}","colorScheme":"light"}`)
	if code != http.StatusOK || got.AccentPalette == nil || *got.AccentPalette != `{"kind":"preset","identity":"tron"}` || got.ColorScheme == nil || *got.ColorScheme != "light" {
		t.Fatalf("round trip: %d %+v", code, got)
	}
	// Absent keeps; "" is a value.
	code, got = patch(`{"colorScheme":""}`)
	if code != http.StatusOK || got.AccentPalette == nil || got.ColorScheme == nil || *got.ColorScheme != "" {
		t.Fatalf("partial patch: %d %+v", code, got)
	}
	for name, body := range map[string]string{
		"scheme":  `{"colorScheme":"sepia"}`,
		"long":    `{"accentPalette":"` + strings.Repeat("x", maxPaletteChoice+1) + `"}`,
		"unknown": `{"font":"comic"}`,
	} {
		if code, _ := patch(body); code != http.StatusBadRequest {
			t.Errorf("%s: expected 400, got %d", name, code)
		}
	}

	w := httptest.NewRecorder()
	s.handleUpdateAppearance(w, httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me/appearance", strings.NewReader(`{}`)))
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("no cookie: expected 401, got %d", w.Code)
	}
}

func TestMeUnauthenticated(t *testing.T) {
	w := httptest.NewRecorder()
	bareService().handleMe(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil))
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", w.Code)
	}
}

func TestCallbackRejectsForgedState(t *testing.T) {
	s := bareService()
	s.providers["github"] = provider{id: "github", config: &oauth2.Config{}}

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/github/callback?state=forged&code=x", nil)
	req.SetPathValue("provider", "github")
	req.AddCookie(&http.Cookie{
		Name: stateCookie, Value: "the-real-state",
		Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode,
	})
	w := httptest.NewRecorder()
	s.handleCallback(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("a forged state got past the check: %d", w.Code)
	}
}

// dev and synthetic are providers with no OAuth app behind them (#2864): their
// start and callback must answer like an unknown provider, never reach an
// OAuth call on a nil config — each such request was a panic and a goroutine
// dump in the log, and the synthetic one is mounted in production.
func TestProvidersWithoutOAuthRefuseTheOAuthDoors(t *testing.T) {
	s := bareService()
	s.providers["dev"] = provider{id: "dev"}
	s.providers["synthetic"] = provider{id: "synthetic"}
	for _, c := range []struct {
		name, path, provider string
		callback             bool
	}{
		{"synthetic start", "/api/auth/synthetic/start", "synthetic", false},
		{"synthetic callback", "/api/auth/synthetic/callback?state=mine&code=x", "synthetic", true},
		{"dev callback", "/api/auth/dev/callback?state=mine&code=x", "dev", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, c.path, nil)
			req.SetPathValue("provider", c.provider)
			// A state cookie the caller set themselves passes the state check.
			req.AddCookie(&http.Cookie{
				Name: stateCookie, Value: "mine",
				Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode,
			})
			w := httptest.NewRecorder()
			if c.callback {
				s.handleCallback(w, req)
			} else {
				s.handleStart(w, req)
			}
			if w.Code != http.StatusNotFound || !strings.Contains(w.Body.String(), `"not_found"`) {
				t.Fatalf("%d %s, want 404 not_found", w.Code, w.Body.String())
			}
		})
	}
}

func TestUnknownProviderIs404(t *testing.T) {
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/facebook/start", nil)
	req.SetPathValue("provider", "facebook")
	w := httptest.NewRecorder()
	bareService().handleStart(w, req)
	if w.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", w.Code)
	}
}

// TestRequireUserRejectsCrossOriginMutation is the shared-boundary test for
// #678: RequireUser is what every mutating handler across every package
// (rooms, chat, dms, friends, playlists, tokens, customworkouts, rides,
// account) resolves auth through, so this is also what now protects
// endpoints that had no Origin check of their own — DELETE /api/me, the
// account purge, being the sharpest example.
func TestRequireUserRejectsCrossOriginMutation(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)

	rec := httptest.NewRecorder()
	base := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	if err := s.startSession(rec, base, user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	cookie := rec.Result().Cookies()[0]

	// A mismatched Origin on a mutating method is refused before the session
	// is even resolved — this is the endpoint DELETE /api/me stands in for.
	cross := httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "http://localhost:8080/api/me", nil)
	cross.AddCookie(cookie)
	cross.Header.Set("Origin", "https://evil.example")
	w := httptest.NewRecorder()
	if _, ok := s.RequireUser(w, cross, "Sign in first."); ok {
		t.Fatalf("cross-origin DELETE was allowed through RequireUser")
	}
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-origin mutation, got %d", w.Code)
	}

	// The same request with a same-origin Origin still resolves normally —
	// legitimate same-origin mutations are unaffected.
	same := httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "http://localhost:8080/api/me", nil)
	same.AddCookie(cookie)
	same.Header.Set("Origin", "http://localhost:8080")
	w2 := httptest.NewRecorder()
	got, ok := s.RequireUser(w2, same, "Sign in first.")
	if !ok || got.ID != user.ID {
		t.Fatalf("same-origin DELETE was refused (ok=%v, code=%d)", ok, w2.Code)
	}

	// A GET carrying the same mismatched Origin is untouched — the check is
	// mutating-method-only, so read paths never trip it.
	get := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "http://localhost:8080/api/me", nil)
	get.AddCookie(cookie)
	get.Header.Set("Origin", "https://evil.example")
	w3 := httptest.NewRecorder()
	if _, ok := s.RequireUser(w3, get, "Sign in first."); !ok {
		t.Fatalf("cross-origin GET was refused — the Origin check must not apply to reads")
	}
}

func TestSameOriginRefusesCrossSite(t *testing.T) {
	s := bareService()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "http://localhost:8080/api/auth/logout", nil)
	req.Header.Set("Origin", "https://evil.example")
	if s.SameOrigin(req) {
		t.Fatalf("cross-origin request passed the origin check")
	}
	req.Header.Set("Origin", "http://"+req.Host)
	if !s.SameOrigin(req) {
		t.Fatalf("same-origin request was refused")
	}
	req.Header.Del("Origin")
	if !s.SameOrigin(req) {
		t.Fatalf("originless (non-browser) request was refused")
	}
}

func TestProvidersFromEnv(t *testing.T) {
	t.Setenv("WATTROOM_OAUTH_GITHUB_ID", "id")
	t.Setenv("WATTROOM_OAUTH_GITHUB_SECRET", "secret")
	got := providersFromEnv("http://localhost:8080")
	if _, ok := got["github"]; !ok {
		t.Fatalf("configured provider missing")
	}
	if _, ok := got["google"]; ok {
		t.Fatalf("unconfigured provider present — its button would 500 on click")
	}
	if got["github"].config.RedirectURL != "http://localhost:8080/api/auth/github/callback" {
		t.Fatalf("wrong callback: %s", got["github"].config.RedirectURL)
	}
}

// A kept token is stored sealed or not at all (#1038), so without a key the
// provider that keeps one is not offered: its button would connect a grant
// nothing can use.
func TestStravaNeedsTheTokenKey(t *testing.T) {
	t.Setenv("WATTROOM_OAUTH_STRAVA_ID", "id")
	t.Setenv("WATTROOM_OAUTH_STRAVA_SECRET", "secret")
	t.Setenv("WATTROOM_OAUTH_GITHUB_ID", "id")
	t.Setenv("WATTROOM_OAUTH_GITHUB_SECRET", "secret")
	log := slog.New(slog.DiscardHandler)
	key, err := secrets.FromKey("TEST_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name   string
		keys   *secrets.Cipher
		strava bool
	}{{"no key", nil, false}, {"a key", key, true}} {
		s := New(nil, log, "http://localhost:8080", false, tc.keys, nil)
		if _, ok := s.providers["strava"]; ok != tc.strava {
			t.Errorf("%s: strava offered = %v, want %v", tc.name, ok, tc.strava)
		}
		if _, ok := s.providers["github"]; !ok {
			t.Errorf("%s: github is missing, and it keeps no token", tc.name)
		}
	}
}

func TestDevLoginGated(t *testing.T) {
	// Absent by default — the door only exists when explicitly opened.
	if _, ok := providersFromEnv("http://localhost:8080")["dev"]; ok {
		t.Fatalf("dev provider present without WATTROOM_DEV_LOGIN")
	}
	t.Setenv("WATTROOM_DEV_LOGIN", "1")
	if _, ok := providersFromEnv("http://localhost:8080")["dev"]; !ok {
		t.Fatalf("dev provider missing with WATTROOM_DEV_LOGIN=1")
	}
}

func TestDevLoginCreatesSession(t *testing.T) {
	t.Setenv("WATTROOM_DEV_LOGIN", "1")
	s := testService(t)
	s.providers = providersFromEnv("http://localhost:8080")
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(),
			"delete from users where id = (select user_id from identities where provider = 'dev')")
	})

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start", nil)
	req.SetPathValue("provider", "dev")
	w := httptest.NewRecorder()
	s.handleStart(w, req)
	if w.Code != http.StatusFound {
		t.Fatalf("dev login: %d %s", w.Code, w.Body.String())
	}
	cookie := w.Result().Cookies()
	if len(cookie) != 1 || cookie[0].Name != sessionCookie {
		t.Fatalf("no session cookie from dev login")
	}
	authed := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
	authed.AddCookie(cookie[0])
	user, ok := s.User(authed)
	if !ok || user.DisplayName != "Dev Rider" {
		t.Fatalf("dev session did not resolve (ok=%v)", ok)
	}
	// Second login reuses the same user — no rider multiplication.
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start", nil)
	req2.SetPathValue("provider", "dev")
	s.handleStart(w2, req2)
	var count int
	_ = s.store.Pool.QueryRow(context.Background(),
		"select count(*) from identities where provider = 'dev'").Scan(&count)
	if count != 1 {
		t.Fatalf("dev login multiplied identities: %d", count)
	}
}

func TestDevLoginAsMintsASecondRider(t *testing.T) {
	// ?as=Nina is a different rider from Dev Rider, and asking twice is still
	// one Nina — the same no-multiplication rule the default identity keeps.
	t.Setenv("WATTROOM_DEV_LOGIN", "1")
	s := testService(t)
	s.providers = providersFromEnv("http://localhost:8080")
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(),
			"delete from users where id in (select user_id from identities where provider = 'dev')")
	})
	login := func(as string) *http.Cookie {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start?as="+as, nil)
		req.SetPathValue("provider", "dev")
		w := httptest.NewRecorder()
		s.handleStart(w, req)
		if w.Code != http.StatusFound {
			t.Fatalf("dev login as %q: %d %s", as, w.Code, w.Body.String())
		}
		return w.Result().Cookies()[0]
	}
	nina := login("Nina")
	login("Nina")
	dev := login("")
	authed := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
	authed.AddCookie(nina)
	if user, ok := s.User(authed); !ok || user.DisplayName != "Nina" {
		t.Fatalf("?as=Nina did not resolve to Nina (ok=%v)", ok)
	}
	authed2 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
	authed2.AddCookie(dev)
	if user, ok := s.User(authed2); !ok || user.DisplayName != "Dev Rider" {
		t.Fatalf("default dev login changed (ok=%v)", ok)
	}
	var count int
	_ = s.store.Pool.QueryRow(context.Background(),
		"select count(*) from identities where provider = 'dev'").Scan(&count)
	if count != 2 {
		t.Fatalf("expected Dev Rider + Nina, got %d dev identities", count)
	}
	// A name the door cannot take is refused, not quietly turned into the
	// one Dev Rider every other agent also lands on (#2876 L9-14): a
	// plausible "l9-ana" put two review lenses' crews on one account.
	for _, as := range []string{"l9-ana", "%3Cscript%3E"} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start?as="+as, nil)
		req.SetPathValue("provider", "dev")
		w := httptest.NewRecorder()
		s.handleStart(w, req)
		var body httpx.ErrorResponse
		_ = json.Unmarshal(w.Body.Bytes(), &body)
		if w.Code != http.StatusBadRequest || body.Error != "validation_error" || body.Field != "as" {
			t.Errorf("?as=%s: %d %s, want 400 validation_error on as", as, w.Code, w.Body.String())
		}
	}
}

func TestParallelDevLoginsShareOneUser(t *testing.T) {
	// The identity-create race (found by parallel e2e workers, same shape as a
	// double-clicked OAuth redirect): every concurrent first sign-in must
	// succeed, and they must all land on ONE user with no orphan rows.
	t.Setenv("WATTROOM_DEV_LOGIN", "1")
	s := testService(t)
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(),
			"delete from users where id in (select user_id from identities where provider = 'dev')")
	})
	mux := http.NewServeMux()
	s.Register(mux)

	const parallel = 8
	codes := make(chan int, parallel)
	var wg sync.WaitGroup
	for range parallel {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start", nil)
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, req)
			codes <- w.Code
		}()
	}
	wg.Wait()
	close(codes)
	for code := range codes {
		if code != http.StatusFound {
			t.Fatalf("a racing sign-in failed: %d", code)
		}
	}

	var users int
	err := s.store.Pool.QueryRow(context.Background(),
		"select count(distinct user_id) from identities where provider = 'dev'").Scan(&users)
	if err != nil || users != 1 {
		t.Fatalf("dev identities map to %d users (err %v), want 1", users, err)
	}
	var orphans int
	err = s.store.Pool.QueryRow(context.Background(),
		"select count(*) from users where display_name = 'Dev Rider' and id not in (select user_id from identities)").Scan(&orphans)
	if err != nil || orphans != 0 {
		t.Fatalf("%d orphan users left behind (err %v)", orphans, err)
	}
}

// The synthetic monitor's sign-in (#153): the one credential that is not OAuth,
// so the cases that matter are "absent config means absent route" and "a wrong
// token gets nothing".
func TestSyntheticSignIn(t *testing.T) {
	token := "test-synthetic-token-not-a-real-secret"

	post := func(t *testing.T, s *Service, header string) *httptest.ResponseRecorder {
		t.Helper()
		rec := httptest.NewRecorder()
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/synthetic", nil)
		if header != "" {
			req.Header.Set("Authorization", header)
		}
		s.handleSynthetic(rec, req)
		return rec
	}

	t.Run("unconfigured is 404, not 401", func(t *testing.T) {
		s := testService(t) // no WATTROOM_SYNTHETIC_TOKEN set
		if got := post(t, s, "Bearer "+token).Code; got != http.StatusNotFound {
			t.Fatalf("want 404 when unconfigured, got %d", got)
		}
	})

	t.Setenv("WATTROOM_SYNTHETIC_TOKEN", token)

	t.Run("valid token starts a session", func(t *testing.T) {
		s := testService(t)
		rec := post(t, s, "Bearer "+token)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("want 204, got %d (%s)", rec.Code, rec.Body.String())
		}
		cookies := rec.Result().Cookies()
		if len(cookies) != 1 || cookies[0].Name != sessionCookie || cookies[0].Value == "" {
			t.Fatalf("expected a session cookie, got %v", cookies)
		}
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
		req.AddCookie(cookies[0])
		user, ok := s.User(req)
		if !ok || user.DisplayName != "Synthetic Monitor" {
			t.Fatalf("session did not resolve to the monitor: ok=%v user=%+v", ok, user)
		}
		t.Cleanup(func() {
			_, _ = s.store.Pool.Exec(context.Background(), "delete from users where id = $1", user.ID)
		})
	})

	for _, tc := range []struct{ name, header string }{
		{"wrong token", "Bearer " + token + "-wrong"},
		{"empty bearer", "Bearer "},
		{"no header at all", ""},
		{"raw token without the scheme", token + "x"},
	} {
		t.Run(tc.name+" is rejected", func(t *testing.T) {
			s := testService(t)
			rec := post(t, s, tc.header)
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("want 401, got %d", rec.Code)
			}
			if len(rec.Result().Cookies()) != 0 {
				t.Fatal("a rejected sign-in must not set a cookie")
			}
		})
	}

	t.Run("synthetic is never offered as a sign-in button", func(t *testing.T) {
		s := testService(t)
		rec := httptest.NewRecorder()
		s.handleProviders(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/providers", nil))
		if strings.Contains(rec.Body.String(), "synthetic") {
			t.Fatalf("synthetic must not appear in the provider list: %s", rec.Body.String())
		}
	})
}

// #236: a Postgres outage must read as internal_error (500), never bounce a
// valid session to login as "unauthorized" (401).
func TestRequireUserTellsOutageFromSignedOut(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)

	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	if err := s.startSession(rec, req, user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	session := rec.Result().Cookies()[0]

	// Ordered: the last case closes the pool.
	tests := []struct {
		name       string
		cookie     *http.Cookie
		breakDB    bool
		wantOK     bool
		wantStatus int
		wantCode   string
	}{
		{"valid session", session, false, true, 0, ""},
		{"no cookie", nil, false, false, http.StatusUnauthorized, "unauthorized"},
		{"stale cookie", &http.Cookie{
			Name: sessionCookie, Value: "stale",
			Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode,
		}, false, false, http.StatusUnauthorized, "unauthorized"},
		{"database down", session, true, false, http.StatusInternalServerError, "internal_error"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.breakDB {
				s.store.Pool.Close()
			}
			w := httptest.NewRecorder()
			r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
			if tt.cookie != nil {
				r.AddCookie(tt.cookie)
			}
			got, ok := s.RequireUser(w, r, "Not signed in.")
			if ok != tt.wantOK {
				t.Fatalf("ok = %v, want %v (body %s)", ok, tt.wantOK, w.Body.String())
			}
			if tt.wantOK {
				if got.ID != user.ID {
					t.Fatalf("wrong user resolved")
				}
				return
			}
			if w.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d (body %s)", w.Code, tt.wantStatus, w.Body.String())
			}
			var body httpx.ErrorResponse
			if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
				t.Fatalf("bad error body %q: %v", w.Body.String(), err)
			}
			if body.Error != tt.wantCode {
				t.Fatalf("error code = %q, want %q", body.Error, tt.wantCode)
			}
		})
	}
}

// --- provider linking (#719) ---

// devLink drives the link flow through the dev provider, which reaches the
// same finishLink/link path a real callback does without an OAuth round trip.
func devLink(t *testing.T, s *Service, session *http.Cookie, as string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet,
		"/api/auth/dev/start?link=1&as="+as, nil)
	req.SetPathValue("provider", "dev")
	if session != nil {
		req.AddCookie(session)
	}
	w := httptest.NewRecorder()
	s.handleStart(w, req)
	return w
}

func devSignIn(t *testing.T, s *Service, as string) *http.Cookie {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start?as="+as, nil)
	req.SetPathValue("provider", "dev")
	w := httptest.NewRecorder()
	s.handleStart(w, req)
	if w.Code != http.StatusFound {
		t.Fatalf("dev sign-in as %q: %d %s", as, w.Code, w.Body.String())
	}
	return w.Result().Cookies()[0]
}

func devIdentityOwners(t *testing.T, s *Service) map[string]string {
	t.Helper()
	rows, err := s.store.Pool.Query(context.Background(),
		"select provider_user_id, user_id::text from identities where provider = 'dev'")
	if err != nil {
		t.Fatalf("query identities: %v", err)
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var pid, uid string
		if err := rows.Scan(&pid, &uid); err != nil {
			t.Fatalf("scan: %v", err)
		}
		out[pid] = uid
	}
	return out
}

func linkOutcome(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	if w.Code != http.StatusFound {
		t.Fatalf("expected a redirect, got %d %s", w.Code, w.Body.String())
	}
	u, err := url.Parse(w.Header().Get("Location"))
	if err != nil {
		t.Fatalf("bad Location %q: %v", w.Header().Get("Location"), err)
	}
	return u.Query().Get("link")
}

func devLinkService(t *testing.T) *Service {
	t.Helper()
	t.Setenv("WATTROOM_DEV_LOGIN", "1")
	s := testService(t)
	s.providers = providersFromEnv("http://localhost:8080")
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(),
			"delete from users where id in (select user_id from identities where provider = 'dev')")
	})
	return s
}

func TestLinkAttachesToTheSignedInUser(t *testing.T) {
	s := devLinkService(t)
	session := devSignIn(t, s, "")

	me := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
	me.AddCookie(session)
	before, ok := s.User(me)
	if !ok {
		t.Fatal("dev sign-in did not resolve")
	}

	w := devLink(t, s, session, "Nina")
	if got := linkOutcome(t, w); got != "connected" {
		t.Fatalf("link outcome = %q, want connected", got)
	}
	// Linking must not re-issue a session: the rider stays who they were.
	for _, c := range w.Result().Cookies() {
		if c.Name == sessionCookie {
			t.Fatalf("link minted a session cookie")
		}
	}
	after, ok := s.User(me)
	if !ok || after.ID != before.ID {
		t.Fatalf("session changed identity across a link (ok=%v)", ok)
	}

	owners := devIdentityOwners(t, s)
	if len(owners) != 2 {
		t.Fatalf("expected two dev identities, got %d: %v", len(owners), owners)
	}
	if owners["local-dev"] != owners["local-dev:nina"] {
		t.Fatalf("link created a second account instead of attaching: %v", owners)
	}
}

func TestLinkRefusesAnIdentityOwnedByAnotherAccount(t *testing.T) {
	s := devLinkService(t)
	// Nina signs up first, so her identity belongs to her account.
	devSignIn(t, s, "Nina")
	session := devSignIn(t, s, "")
	beforeOwners := devIdentityOwners(t, s)

	w := devLink(t, s, session, "Nina")
	if got := linkOutcome(t, w); got != "taken" {
		t.Fatalf("link outcome = %q, want taken", got)
	}
	// Nothing moved: stealing the row would hand this rider Nina's account.
	if got := devIdentityOwners(t, s); !maps.Equal(got, beforeOwners) {
		t.Fatalf("refused link still wrote: before %v, after %v", beforeOwners, got)
	}
}

func TestLinkIsIdempotent(t *testing.T) {
	s := devLinkService(t)
	session := devSignIn(t, s, "")
	before := devIdentityOwners(t, s)

	if got := linkOutcome(t, devLink(t, s, session, "")); got != "connected" {
		t.Fatalf("re-linking an owned identity = %q, want connected", got)
	}
	if got := devIdentityOwners(t, s); !maps.Equal(got, before) {
		t.Fatalf("re-link changed rows: before %v, after %v", before, got)
	}
}

func TestLinkWithoutASessionIsRefused(t *testing.T) {
	s := devLinkService(t)
	w := devLink(t, s, nil, "Nina")
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous link: %d %s", w.Code, w.Body.String())
	}
	if owners := devIdentityOwners(t, s); len(owners) != 0 {
		t.Fatalf("anonymous link wrote identities: %v", owners)
	}
}

func TestLinkIntentRidesInTheState(t *testing.T) {
	t.Setenv("WATTROOM_OAUTH_GITHUB_ID", "id")
	t.Setenv("WATTROOM_OAUTH_GITHUB_SECRET", "secret")
	s := testService(t)
	s.providers = providersFromEnv("http://localhost:8080")
	user := testUser(t, s)

	sess := httptest.NewRecorder()
	seed := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	if err := s.startSession(sess, seed, user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	session := sess.Result().Cookies()[0]

	start := func(query string) string {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/github/start"+query, nil)
		req.SetPathValue("provider", "github")
		req.AddCookie(session)
		w := httptest.NewRecorder()
		s.handleStart(w, req)
		if w.Code != http.StatusFound {
			t.Fatalf("start%s: %d %s", query, w.Code, w.Body.String())
		}
		for _, c := range w.Result().Cookies() {
			if c.Name == stateCookie {
				return c.Value
			}
		}
		t.Fatalf("start%s set no state cookie", query)
		return ""
	}

	if state := start("?link=1"); !strings.HasPrefix(state, linkStatePrefix) {
		t.Fatalf("link start did not mark the state: %q", state)
	}
	// A plain sign-in must never be read back as a link.
	if state := start(""); strings.HasPrefix(state, linkStatePrefix) {
		t.Fatalf("sign-in state carries the link prefix: %q", state)
	}
}

func TestLinkRefusesASecondIdentityForTheSameProvider(t *testing.T) {
	// GetUserIdentity is a :one query, so two Strava rows on one account would
	// leave the upload worker picking a grant arbitrarily. Linking is what
	// makes that reachable, so linking is what has to refuse it.
	s := testService(t)
	user := testUser(t, s)
	p := provider{id: "github"}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(),
			"delete from identities where user_id = $1", user.ID)
	})

	first := identity{ProviderUserID: "gh-1", DisplayName: "First"}
	if err := s.link(req, p, first, &oauth2.Token{}, user.ID); err != nil {
		t.Fatalf("first link: %v", err)
	}
	second := identity{ProviderUserID: "gh-2", DisplayName: "Second"}
	if err := s.link(req, p, second, &oauth2.Token{}, user.ID); !errors.Is(err, errProviderAlreadyLinked) {
		t.Fatalf("second github link = %v, want errProviderAlreadyLinked", err)
	}
	var count int
	_ = s.store.Pool.QueryRow(context.Background(),
		"select count(*) from identities where user_id = $1", user.ID).Scan(&count)
	if count != 1 {
		t.Fatalf("refused link still wrote: %d identities", count)
	}
	// Re-authorizing the one it already has stays a no-op, not a duplicate.
	if err := s.link(req, p, first, &oauth2.Token{}, user.ID); err != nil {
		t.Fatalf("re-link of the owned identity: %v", err)
	}
}

// #784 turns on knowing which of the two things happened: a rider who meant to
// reach the account they already have has otherwise silently made a second.
func TestUpsertReportsWhetherItCreated(t *testing.T) {
	s := testService(t)
	p := provider{id: "dev"}
	ident := identity{ProviderUserID: "created-flag-test", DisplayName: "Flag Test"}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)

	user, created, err := s.upsert(req, p, ident, &oauth2.Token{})
	if err != nil {
		t.Fatalf("first upsert: %v", err)
	}
	t.Cleanup(func() {
		_, _ = s.store.Pool.Exec(context.Background(), "delete from users where id = $1", user.ID)
	})
	if !created {
		t.Fatal("the first sign-in did not report creating the account")
	}

	again, created, err := s.upsert(req, p, ident, &oauth2.Token{})
	if err != nil {
		t.Fatalf("second upsert: %v", err)
	}
	if created {
		t.Fatal("a returning sign-in reported creating an account")
	}
	if again.ID != user.ID {
		t.Fatal("the second sign-in landed on a different account")
	}
}

func TestAfterSignIn(t *testing.T) {
	if got := afterSignIn("github", false); got != "/" {
		t.Errorf("returning rider goes to %q", got)
	}
	if got := afterSignIn("github", true); got != "/?new=github" {
		t.Errorf("new account goes to %q", got)
	}
}

// LTHR follows the account (#1571): it used to live in one browser's
// localStorage, and the rider who measured it on the web opened the desktop
// app to "—". Set, kept when absent, cleared by zero.
func TestUpdateMeCarriesLthr(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)
	rec := httptest.NewRecorder()
	if err := s.startSession(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), user.ID); err != nil {
		t.Fatalf("start session: %v", err)
	}
	cookie := rec.Result().Cookies()[0]
	patch := func(body string) meResponse {
		t.Helper()
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/api/me", strings.NewReader(body))
		req.AddCookie(cookie)
		w := httptest.NewRecorder()
		s.handleUpdateMe(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("patch %s = %d: %s", body, w.Code, w.Body.String())
		}
		var got meResponse
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("decode: %v", err)
		}
		return got
	}
	if got := patch(`{"displayName":"x","ftpWatts":250,"weightKg":80,"lthr":166}`); got.Lthr == nil || *got.Lthr != 166 {
		t.Fatalf("set: %+v", got.Lthr)
	}
	// A client that predates the field keeps the anchor.
	if got := patch(`{"displayName":"x","ftpWatts":255,"weightKg":80}`); got.Lthr == nil || *got.Lthr != 166 {
		t.Fatalf("absent should keep: %+v", got.Lthr)
	}
	if got := patch(`{"displayName":"x","ftpWatts":255,"weightKg":80,"lthr":0}`); got.Lthr != nil {
		t.Fatalf("zero should clear: %d", *got.Lthr)
	}
	// The account keeps whole numbers, a rider's scales do not.
	if got := patch(`{"displayName":"x","ftpWatts":254.6,"weightKg":72.4,"lthr":165.5}`); got.FtpWatts != 255 || got.WeightKg != 72 || got.Lthr == nil || *got.Lthr != 166 {
		t.Fatalf("decimals should round: %+v", got)
	}
}

// docs/SPEC.md's LTHR-from-a-ride prompt (#1620) reaches the client on
// /api/me, and only when it should. A silent failure either way: a body that
// quietly never carries the field leaves the feature invisible with every
// test below it green, and one that carries it for a rider with no LTHR set
// asks them to raise a number they do not have.
func TestMeSuggestsLthrFromAQualifyingRide(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)
	ctx := t.Context()

	// A solo 30-minute ride whose last 20 minutes averaged 172 bpm.
	hr := int16(172)
	if _, err := s.store.Queries.CreateRide(ctx, db.CreateRideParams{
		UserID: user.ID, WorkoutName: "Field test",
		StartedAt: pgtype.Timestamptz{Time: time.Now().Add(-time.Hour), Valid: true},
		Seconds:   1800, AvgWatts: 210, Kj: 378, Execution: 0.9, FtpWatts: 200,
		Samples: []byte("{}"), Curve: []byte(`{}`), Xp: 10, Last20mHr: &hr,
	}); err != nil {
		t.Fatal(err)
	}

	me := func() meResponse {
		t.Helper()
		fresh, err := s.store.Queries.GetUser(ctx, user.ID)
		if err != nil {
			t.Fatal(err)
		}
		return s.fullMe(ctx, fresh)
	}

	// No LTHR set: nothing for the average to exceed, so no prompt.
	if got := me().SuggestedLthr; got != 0 {
		t.Fatalf("suggested %d bpm to a rider with no LTHR set", got)
	}

	set := func(bpm int16) {
		t.Helper()
		if _, err := s.store.Pool.Exec(ctx, "update users set lthr = $2 where id = $1", user.ID, bpm); err != nil {
			t.Fatal(err)
		}
	}
	// 172 > 160 × 1.02 = 163.2 → prompt with the average itself.
	set(160)
	if got := me().SuggestedLthr; got != 172 {
		t.Fatalf("suggestedLthr = %d, want 172", got)
	}
	// Within 2 % of what is already set: silence.
	set(170)
	if got := me().SuggestedLthr; got != 0 {
		t.Fatalf("suggested %d bpm inside the 2 %% tolerance", got)
	}
}

// The dev login opens on a local origin only, and never for a cross-site
// fetch (#1603).
func TestDevLoginIsLocalOnly(t *testing.T) {
	t.Setenv("WATTROOM_DEV_LOGIN", "1")
	for base, want := range map[string]bool{
		"http://localhost:8080":      true,
		"http://app.localhost:5173":  true,
		"http://127.0.0.1:8101":      true,
		"http://192.168.1.20:8080":   true,
		"https://wattroom.ch":        false,
		"https://staging.example.io": false,
	} {
		_, open := providersFromEnv(base)["dev"]
		if open != want {
			t.Errorf("%s: dev provider open=%v, want %v", base, open, want)
		}
		if err := DevLoginMisconfigured(base); (err == nil) != want {
			t.Errorf("%s: boot check err=%v, want refused=%v", base, err, !want)
		}
	}
	t.Setenv("WATTROOM_DEV_LOGIN", "")
	if err := DevLoginMisconfigured("https://wattroom.ch"); err != nil {
		t.Fatalf("off is never misconfigured: %v", err)
	}

	s := testService(t)
	s.providers["dev"] = provider{id: "dev"}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start?as=Mallory", nil)
	req.SetPathValue("provider", "dev")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	w := httptest.NewRecorder()
	s.handleStart(w, req)
	if w.Code != http.StatusForbidden || len(w.Result().Cookies()) != 0 {
		t.Fatalf("a cross-site fetch got %d with %d cookies", w.Code, len(w.Result().Cookies()))
	}
}

// The synthetic door is unauthenticated by default and guarded by nothing but
// this value's secrecy, so the operator's string is checked at boot the way
// WATTROOM_TOKEN_KEY's is (ADR-0035) rather than warned about (#2258).
func TestSyntheticTokenIsCheckedAtBoot(t *testing.T) {
	for _, tc := range []struct {
		name, token string
		refused     bool
	}{
		{"unset — the door is not mounted at all", "", false},
		{"a short one is an open door with a doorbell", "hunter2", true},
		{"one character under the floor", strings.Repeat("a", minSyntheticToken-1), true},
		{"a pasted value with a trailing newline never matches the header", strings.Repeat("a", minSyntheticToken) + "\n", true},
		{"32 characters", strings.Repeat("a", minSyntheticToken), false},
		{"openssl rand -hex 32", strings.Repeat("0f", 32), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("WATTROOM_SYNTHETIC_TOKEN", tc.token)
			if err := SyntheticTokenMisconfigured(); (err != nil) != tc.refused {
				t.Errorf("err = %v, want refused=%v", err, tc.refused)
			}
		})
	}
}

// Sign out everywhere keeps the session that asked and ends the rest (#1607).
func TestLogoutEverywhereKeepsThisSession(t *testing.T) {
	s := testService(t)
	user := testUser(t, s)
	cookies := make([]*http.Cookie, 2)
	for i := range cookies {
		rec := httptest.NewRecorder()
		if err := s.startSession(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), user.ID); err != nil {
			t.Fatalf("start session %d: %v", i, err)
		}
		cookies[i] = rec.Result().Cookies()[0]
	}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/logout-everywhere", nil)
	req.AddCookie(cookies[0])
	w := httptest.NewRecorder()
	s.handleLogoutEverywhere(w, req)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"signedOut":1`) {
		t.Fatalf("logout everywhere: %d %s", w.Code, w.Body.String())
	}
	for i, want := range []bool{true, false} {
		probe := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/me", nil)
		probe.AddCookie(cookies[i])
		_, err := s.lookup(probe)
		if (err == nil) != want {
			t.Fatalf("session %d alive=%v, want %v", i, err == nil, want)
		}
	}
}

// The passkey sign-in doors are budgeted per address (#1606): past the
// window one address gets 429s while another still gets in.
func TestPasskeyLoginIsThrottledPerAddress(t *testing.T) {
	s := testService(t)
	if s.wa == nil {
		t.Skip("no relying party on this base URL")
	}
	// The second half of this test is about what happens behind a proxy, so
	// it declares one (#2258): with none declared the header is caller-written
	// and ClientIP does not read it at all.
	httpx.TrustProxyHeader(true)
	t.Cleanup(func() { httpx.TrustProxyHeader(false) })
	start := func(ip string) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/passkey/login/start", nil)
		req.RemoteAddr = ip + ":4242"
		w := httptest.NewRecorder()
		s.handlePasskeyLoginStart(w, req)
		return w.Code
	}
	for i := 0; i < loginAttemptsPerWindow; i++ {
		if code := start("203.0.113.9"); code != http.StatusOK {
			t.Fatalf("attempt %d from the first address: %d", i, code)
		}
	}
	if code := start("203.0.113.9"); code != http.StatusTooManyRequests {
		t.Fatalf("past the window: %d, want 429", code)
	}
	if code := start("203.0.113.10"); code != http.StatusOK {
		t.Fatalf("another address: %d", code)
	}
	// Behind the proxy, the LAST hop of X-Forwarded-For is the address — the
	// one the proxy appended. The first hop is whatever the caller wrote,
	// and reading it handed a fresh budget to anyone who wrote a fresh one
	// per request (#1824).
	forwarded := func(xff string) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/passkey/login/start", nil)
		req.RemoteAddr = "10.0.0.1:1"
		req.Header.Set("X-Forwarded-For", xff)
		w := httptest.NewRecorder()
		s.handlePasskeyLoginStart(w, req)
		return w.Code
	}
	if code := forwarded("198.51.100.1, 203.0.113.9"); code != http.StatusTooManyRequests {
		t.Fatalf("the proxy's hop is not the peer: %d", code)
	}
	if code := forwarded("203.0.113.9, 198.51.100.77"); code != http.StatusOK {
		t.Fatalf("a caller-written first hop reached the throttled bucket: %d", code)
	}
}

// The resend window is on the wire (#1608).
func TestMeSaysWhenToAskAgain(t *testing.T) {
	pending := "rider@example.test"
	fresh := db.User{EmailPending: &pending, EmailVerifyExpires: pgtype.Timestamptz{Time: time.Now().Add(emailVerifyTTL), Valid: true}}
	at := resendAt(fresh)
	if at == nil || time.Until(*at) > emailResendAfter || time.Until(*at) < emailResendAfter-time.Minute {
		t.Fatalf("fresh link: resend at %v", at)
	}
	old := fresh
	old.EmailVerifyExpires.Time = time.Now().Add(emailVerifyTTL - emailResendAfter - time.Second)
	if resendAt(old) != nil {
		t.Fatal("past the window there is nothing to wait for")
	}
	if resendAt(db.User{}) != nil {
		t.Fatal("no pending address, no window")
	}
}

// A dev rider is the same account id on every fresh database (#3992): the hub
// orders a roster by id, so design shots seat their riders in one order only
// while this holds. The literal pins it across processes, not just reruns.
func TestDevRiderIDIsStableAcrossFreshDatabases(t *testing.T) {
	s := devLinkService(t)
	const designer = "014f2bfb-c40b-5f36-bf67-8fc00a84403d"
	for range 2 {
		devSignIn(t, s, "Designer")
		if got := devIdentityOwners(t, s)["local-dev:designer"]; got != designer {
			t.Fatalf("Designer's user id = %q, want %q", got, designer)
		}
		// The next sign-in meets an empty table, as a fresh database would.
		if _, err := s.store.Pool.Exec(t.Context(), "delete from users where id = $1", designer); err != nil {
			t.Fatalf("delete: %v", err)
		}
	}
}

// First sign-ins of one dev rider race to the same user row; a loser adopts
// it and must not delete it as its own orphan.
func TestDevSignInRaceKeepsTheSharedRow(t *testing.T) {
	s := devLinkService(t)
	var wg sync.WaitGroup
	codes := make([]int, 8)
	for i := range codes {
		wg.Go(func() {
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/dev/start?as=Racer", nil)
			req.SetPathValue("provider", "dev")
			w := httptest.NewRecorder()
			s.handleStart(w, req)
			codes[i] = w.Code
		})
	}
	wg.Wait()
	for i, code := range codes {
		if code != http.StatusFound {
			t.Fatalf("sign-in %d: %d", i, code)
		}
	}
	if _, err := s.store.Queries.GetUser(t.Context(), devIdentity("Racer").UserID); err != nil {
		t.Fatalf("the shared row is gone: %v", err)
	}
}
