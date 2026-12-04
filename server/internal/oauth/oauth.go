// Package oauth is the sign-in an app such as Claude uses to reach /mcp
// (docs/spec/coach.md): an OAuth 2.1 authorization server for public clients
// only. PKCE S256 on every code, refresh tokens that rotate, clients that
// register themselves (RFC 7591) or name themselves by a metadata URL (CIMD),
// and the two discovery documents (RFC 9728, RFC 8414) that point an app here
// from the 401 /mcp answers.
//
// The rider allows an app on /oauth/authorize, a page of the SPA, which reads
// and answers the request through /api/oauth/authorize with the session
// cookie. A connection is a row in api_tokens beside the personal tokens, so
// Settings › Data lists and revokes both, and the purge and the recovery
// sweep reach both.
package oauth

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/budget"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/tokens"
)

const (
	codeTTL   = 5 * time.Minute
	accessTTL = time.Hour
	// The scopes a connection carries (docs/spec/coach.md): read is every
	// read tool, write adds the tools that plan and create. Write implies
	// read.
	ScopeRead  = "read"
	ScopeWrite = "write"
	// A metadata document is a few hundred bytes; the CIMD draft suggests
	// an authorization server may refuse anything over 5 KB.
	maxClientDocument = 5 << 10
	cimdTTL           = time.Hour
	maxCached         = 1024
)

// UserSource is the session-cookie rider: the consent page's requests are
// the rider's own clicks, behind the app's CSRF boundary.
type UserSource interface {
	RequireUser(w http.ResponseWriter, r *http.Request, signInMessage string) (db.User, bool)
}

// Alarm is the security mail (ADR-0030): a connection outlives the session
// that allowed it, like a personal token.
type Alarm interface {
	AppConnected(user db.User)
}

// Fetcher reads a client's metadata document through the guarded outbound
// client (ADR-0031): the URL is a stranger's.
type Fetcher interface {
	JSON(ctx context.Context, raw string, max int64, into any) error
}

type Service struct {
	store  *store.Store
	users  UserSource
	alarm  Alarm
	fetch  Fetcher
	log    *slog.Logger
	issuer string
	now    func() time.Time

	mu sync.Mutex
	// ponytail: codes in memory, one server (WATTROOM.md). A restart in
	// the five minutes between Allow and the app's exchange costs the rider
	// one more click.
	codes map[string]code
	docs  map[string]cachedClient

	registrations *budget.Budget[string]
	exchanges     *budget.Budget[string]
}

func New(st *store.Store, users UserSource, alarm Alarm, fetch Fetcher, baseURL string, log *slog.Logger) *Service {
	return &Service{
		store: st, users: users, alarm: alarm, fetch: fetch, log: log,
		issuer: strings.TrimRight(baseURL, "/"), now: time.Now,
		codes: map[string]code{}, docs: map[string]cachedClient{},
		// A registration is an unauthenticated insert; Claude makes one per
		// new connection, nobody honest makes twenty an hour.
		registrations: budget.New[string](20, time.Hour),
		exchanges:     budget.New[string](60, time.Minute),
	}
}

// Resource is the MCP endpoint's canonical URI: the `resource` an app asks a
// token for (RFC 8707) and the one /mcp's metadata names.
func (s *Service) Resource() string { return s.issuer + "/mcp" }

// ResourceMetadataURL is where /mcp's 401 points an app (RFC 9728).
func (s *Service) ResourceMetadataURL() string {
	return s.issuer + "/.well-known/oauth-protected-resource/mcp"
}

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /.well-known/oauth-protected-resource", cors(s.handleResourceMetadata))
	mux.HandleFunc("GET /.well-known/oauth-protected-resource/mcp", cors(s.handleResourceMetadata))
	mux.HandleFunc("GET /.well-known/oauth-authorization-server", cors(s.handleServerMetadata))
	mux.HandleFunc("POST /api/oauth/register", cors(s.handleRegister))
	mux.HandleFunc("POST /api/oauth/token", cors(s.handleToken))
	mux.HandleFunc("POST /api/oauth/revoke", cors(s.handleRevoke))
	// A browser-based client (the MCP Inspector) preflights the calls it
	// makes cross-origin. None of these carries a cookie.
	for _, path := range []string{"/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp",
		"/.well-known/oauth-authorization-server", "/api/oauth/register", "/api/oauth/token", "/api/oauth/revoke"} {
		mux.HandleFunc("OPTIONS "+path, cors(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	}
	mux.HandleFunc("GET /api/oauth/authorize", s.handleConsent)
	mux.HandleFunc("POST /api/oauth/authorize", s.handleDecide)
}

// cors opens a cookieless protocol endpoint to any origin.
func cors(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, MCP-Protocol-Version")
		next(w, r)
	}
}

func (s *Service) handleResourceMetadata(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"resource":                 s.Resource(),
		"authorization_servers":    []string{s.issuer},
		"scopes_supported":         []string{ScopeRead, ScopeWrite},
		"bearer_methods_supported": []string{"header"},
		"resource_name":            "WattRoom",
	})
}

func (s *Service) handleServerMetadata(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"issuer":                                         s.issuer,
		"authorization_endpoint":                         s.issuer + "/oauth/authorize",
		"token_endpoint":                                 s.issuer + "/api/oauth/token",
		"registration_endpoint":                          s.issuer + "/api/oauth/register",
		"revocation_endpoint":                            s.issuer + "/api/oauth/revoke",
		"response_types_supported":                       []string{"code"},
		"grant_types_supported":                          []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":               []string{"S256"},
		"token_endpoint_auth_methods_supported":          []string{"none"},
		"revocation_endpoint_auth_methods_supported":     []string{"none"},
		"scopes_supported":                               []string{ScopeRead, ScopeWrite},
		"client_id_metadata_document_supported":          true,
		"authorization_response_iss_parameter_supported": true,
	})
}

// oauthError is RFC 6749's error body, which every OAuth client parses: the
// protocol endpoints answer in it rather than in the app's {error, message}.
func oauthError(w http.ResponseWriter, status int, code, description string) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, status, map[string]string{"error": code, "error_description": description})
}

// client is an app as this server knows it: registered here, or described by
// the document at its client_id.
type client struct {
	ID        string
	Name      string
	Redirects []string
	// Document: the client_id is an https URL whose host vouches for the
	// app. A registered client's name is only what it said about itself.
	Document bool
}

type cachedClient struct {
	client client
	at     time.Time
}

var errUnknownClient = errors.New("oauth: unknown client")

func (s *Service) client(ctx context.Context, id string) (client, error) {
	if strings.HasPrefix(id, "https://") {
		return s.documentClient(ctx, id)
	}
	row, err := s.store.Queries.GetOAuthClient(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return client{}, errUnknownClient
	}
	if err != nil {
		return client{}, err
	}
	return client{ID: row.ID, Name: row.Name, Redirects: row.RedirectUris}, nil
}

// documentClient is CIMD: the client_id is the URL of its own metadata.
func (s *Service) documentClient(ctx context.Context, id string) (client, error) {
	u, err := url.Parse(id)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Fragment != "" ||
		u.Path == "" || u.Path == "/" || slices.Contains(strings.Split(u.Path, "/"), "..") ||
		slices.Contains(strings.Split(u.Path, "/"), ".") || s.fetch == nil {
		return client{}, errUnknownClient
	}
	s.mu.Lock()
	cached, ok := s.docs[id]
	s.mu.Unlock()
	// ponytail: a fixed hour rather than the document's cache headers.
	if ok && s.now().Sub(cached.at) < cimdTTL {
		return cached.client, nil
	}
	var doc struct {
		ClientID     string   `json:"client_id"`
		ClientName   string   `json:"client_name"`
		RedirectURIs []string `json:"redirect_uris"`
		AuthMethod   string   `json:"token_endpoint_auth_method"`
	}
	if err := s.fetch.JSON(ctx, id, maxClientDocument, &doc); err != nil {
		s.log.Warn("oauth client document unreadable", "client", id, "err", err)
		return client{}, errUnknownClient
	}
	// The document must name itself, and this server takes public clients
	// only: no shared secret travels with a URL anyone can read.
	if doc.ClientID != id || len(doc.RedirectURIs) == 0 || doc.AuthMethod != "" && doc.AuthMethod != "none" {
		return client{}, errUnknownClient
	}
	c := client{ID: id, Name: appName(doc.ClientName, u.Host), Redirects: doc.RedirectURIs, Document: true}
	s.mu.Lock()
	if len(s.docs) >= maxCached {
		clear(s.docs)
	}
	s.docs[id] = cachedClient{client: c, at: s.now()}
	s.mu.Unlock()
	return c, nil
}

// appName is what the rider reads an app as: its own name, cut to what the
// connections list holds, or its host.
func appName(name, fallback string) string {
	name = strings.TrimSpace(strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, name))
	if name == "" {
		name = fallback
	}
	if utf8.RuneCountInString(name) > 60 {
		name = string([]rune(name)[:60])
	}
	return name
}

// redirectAllowed matches a redirect exactly, or a loopback one with any port
// (RFC 8252 §7.3): Claude Code listens on a port it picks per sign-in, and
// registers http://localhost/callback and http://127.0.0.1/callback.
func redirectAllowed(registered []string, got string) bool {
	if slices.Contains(registered, got) {
		return true
	}
	g, err := url.Parse(got)
	if err != nil || g.Scheme != "http" || !loopback(g.Hostname()) {
		return false
	}
	for _, raw := range registered {
		r, err := url.Parse(raw)
		if err == nil && r.Scheme == "http" && r.Hostname() == g.Hostname() &&
			r.Path == g.Path && r.RawQuery == g.RawQuery {
			return true
		}
	}
	return false
}

func loopback(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// validRedirect is what a registration may name: https anywhere, http only
// back to this machine. ponytail: no private-use schemes (myapp://); add them
// when an app that needs one asks.
func validRedirect(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.Fragment != "" || u.User != nil {
		return false
	}
	return u.Scheme == "https" || u.Scheme == "http" && loopback(u.Hostname())
}

func (s *Service) handleRegister(w http.ResponseWriter, r *http.Request) {
	if !s.registrations.Spend(httpx.ClientIP(r)) {
		oauthError(w, http.StatusTooManyRequests, "slow_down", "Too many registrations from this address. Try again in an hour.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	var req struct {
		RedirectURIs []string `json:"redirect_uris"`
		ClientName   string   `json:"client_name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		oauthError(w, http.StatusBadRequest, "invalid_client_metadata", "The registration is not a JSON object.")
		return
	}
	if len(req.RedirectURIs) == 0 || len(req.RedirectURIs) > 10 {
		oauthError(w, http.StatusBadRequest, "invalid_redirect_uri", "Name one to ten redirect_uris.")
		return
	}
	for _, u := range req.RedirectURIs {
		if !validRedirect(u) {
			oauthError(w, http.StatusBadRequest, "invalid_redirect_uri",
				"A redirect_uri must be https, or http to localhost or 127.0.0.1.")
			return
		}
	}
	id, _, err := tokens.Mint("wrc_")
	if err != nil {
		httpx.Fail(w, s.log, "oauth client id failed", err, "The registration could not be saved.")
		return
	}
	host := ""
	if u, err := url.Parse(req.RedirectURIs[0]); err == nil {
		host = u.Hostname()
	}
	name := appName(req.ClientName, host)
	if err := s.store.Queries.PruneOAuthClients(r.Context()); err != nil {
		s.log.Warn("oauth client prune failed", "err", err)
	}
	if err := s.store.Queries.CreateOAuthClient(r.Context(), db.CreateOAuthClientParams{
		ID: id, Name: name, RedirectUris: req.RedirectURIs,
	}); err != nil {
		httpx.Fail(w, s.log, "oauth client register failed", err, "The registration could not be saved.")
		return
	}
	s.log.Info("oauth client registered", "client", name, "redirectHost", host)
	w.Header().Set("Cache-Control", "no-store")
	// Whatever auth method was asked for, this client is public: no secret
	// is issued, and the answer says so (RFC 7591 §3.2.1 lets the server
	// replace a requested value).
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"client_id":                  id,
		"client_id_issued_at":        s.now().Unix(),
		"client_name":                name,
		"redirect_uris":              req.RedirectURIs,
		"grant_types":                []string{"authorization_code", "refresh_token"},
		"response_types":             []string{"code"},
		"token_endpoint_auth_method": "none",
	})
}

// request is an authorization request, checked. A failure before the client
// and its redirect are known is shown on the page; after, it goes back to
// the app on its redirect, as RFC 6749 §4.1.2.1 orders.
type request struct {
	client    client
	redirect  string
	state     string
	challenge string
	write     bool
}

type requestError struct {
	// redirect is set once the client and redirect are trusted.
	redirect string
	message  string
}

func (s *Service) parseRequest(ctx context.Context, q url.Values) (request, *requestError, error) {
	c, err := s.client(ctx, q.Get("client_id"))
	if errors.Is(err, errUnknownClient) {
		return request{}, &requestError{message: "This app is not known to WattRoom. Remove the connection in the app and add it again."}, nil
	}
	if err != nil {
		return request{}, nil, err
	}
	redirect := q.Get("redirect_uri")
	if redirect == "" && len(c.Redirects) == 1 {
		redirect = c.Redirects[0]
	}
	if !redirectAllowed(c.Redirects, redirect) {
		return request{}, &requestError{message: "This sign-in link sends you somewhere the app never registered. Start again from the app."}, nil
	}
	req := request{client: c, redirect: redirect, state: q.Get("state"), challenge: q.Get("code_challenge")}
	fail := func(code, description string) (request, *requestError, error) {
		return request{}, &requestError{redirect: s.redirectURL(req, url.Values{
			"error": {code}, "error_description": {description},
		}), message: description}, nil
	}
	if q.Get("response_type") != "code" {
		return fail("unsupported_response_type", "Only response_type=code is supported.")
	}
	if req.challenge == "" || q.Get("code_challenge_method") != "S256" {
		return fail("invalid_request", "PKCE with code_challenge_method=S256 is required.")
	}
	if res := q.Get("resource"); res != "" && !s.sameResource(res) {
		return fail("invalid_target", "The resource is not "+s.Resource()+".")
	}
	req.write = wantsWrite(q.Get("scope"))
	return req, nil, nil
}

// wantsWrite reads a requested scope. No scope at all asks for everything:
// the rider still chooses on the consent page. Unknown scopes (offline_access
// among them) are ignored rather than refused.
func wantsWrite(scope string) bool {
	fields := strings.Fields(scope)
	return len(fields) == 0 || slices.Contains(fields, ScopeWrite) || !slices.Contains(fields, ScopeRead)
}

func scopeOf(write bool) string {
	if write {
		return ScopeRead + " " + ScopeWrite
	}
	return ScopeRead
}

// sameResource compares a `resource` to /mcp, or to the origin, ignoring the
// case of scheme and host and a trailing slash.
func (s *Service) sameResource(raw string) bool {
	canon := func(raw string) string {
		u, err := url.Parse(raw)
		if err != nil || u.Fragment != "" {
			return "\x00"
		}
		return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host) + strings.TrimRight(u.Path, "/")
	}
	got := canon(raw)
	return got == canon(s.Resource()) || got == canon(s.issuer)
}

func (s *Service) redirectURL(req request, params url.Values) string {
	u, err := url.Parse(req.redirect)
	if err != nil {
		return ""
	}
	q := u.Query()
	for k, v := range params {
		q[k] = v
	}
	if req.state != "" {
		q.Set("state", req.state)
	}
	q.Set("iss", s.issuer)
	u.RawQuery = q.Encode()
	return u.String()
}

// handleConsent is what the consent page shows: which app, where it sends
// the rider back to, and whether it asks to plan.
func (s *Service) handleConsent(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.users.RequireUser(w, r, "Sign in to connect an app."); !ok {
		return
	}
	req, bad, err := s.parseRequest(r.Context(), r.URL.Query())
	if err != nil {
		httpx.Fail(w, s.log, "oauth consent failed", err, "The app could not be checked. Try again.")
		return
	}
	if bad != nil {
		// The page shows the error and a way back rather than sending the
		// rider on unasked: a registered redirect is any https URL, and an
		// automatic one would make this an open redirector.
		if bad.redirect != "" {
			httpx.WriteJSON(w, http.StatusOK, map[string]string{"redirect": bad.redirect, "message": bad.message})
			return
		}
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", bad.message)
		return
	}
	u, _ := url.Parse(req.redirect)
	host := u.Hostname()
	if req.client.Document {
		cu, _ := url.Parse(req.client.ID)
		host = cu.Hostname()
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"app": map[string]any{
			"name": req.client.Name,
			// Who vouches for it: the metadata URL's host, or for an app
			// that registered itself, where it sends the rider back to.
			"host":     host,
			"verified": req.client.Document,
			// Back to a program on this computer: anything running here
			// could have asked (MCP security considerations).
			"local": loopback(u.Hostname()),
		},
		"write": req.write,
	})
}

// handleDecide is the rider's Allow or Cancel. The page sends the request's
// own query back, so nothing it shows can differ from what is checked here.
func (s *Service) handleDecide(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Sign in to connect an app.")
	if !ok {
		return
	}
	var body struct {
		Query string `json:"query"`
		Allow bool   `json:"allow"`
		Write bool   `json:"write"`
	}
	if err := httpx.DecodeStrict(r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	q, err := url.ParseQuery(strings.TrimPrefix(body.Query, "?"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That sign-in link could not be read. Start again from the app.")
		return
	}
	req, bad, err := s.parseRequest(r.Context(), q)
	if err != nil {
		httpx.Fail(w, s.log, "oauth decide failed", err, "The app could not be checked. Try again.")
		return
	}
	if bad != nil {
		if bad.redirect != "" {
			httpx.WriteJSON(w, http.StatusOK, map[string]string{"redirect": bad.redirect})
			return
		}
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", bad.message)
		return
	}
	if !body.Allow {
		s.log.Info("oauth consent declined", "user", store.UUIDString(user.ID), "client", req.client.Name)
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"redirect": s.redirectURL(req, url.Values{
			"error": {"access_denied"}, "error_description": {"The rider cancelled."},
		})})
		return
	}
	raw, hash, err := tokens.Mint("wrk_")
	if err != nil {
		httpx.Fail(w, s.log, "oauth code failed", err, "The app could not be connected. Try again.")
		return
	}
	s.mu.Lock()
	now := s.now()
	for k, c := range s.codes {
		if now.After(c.expires) {
			delete(s.codes, k)
		}
	}
	s.codes[hex.EncodeToString(hash)] = code{
		user: user, client: req.client, redirect: req.redirect, challenge: req.challenge,
		write: req.write && body.Write, expires: now.Add(codeTTL),
	}
	s.mu.Unlock()
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"redirect": s.redirectURL(req, url.Values{"code": {raw}})})
}

// code is an authorization code between the rider's Allow and the app's
// exchange: single use, five minutes.
type code struct {
	user      db.User
	client    client
	redirect  string
	challenge string
	write     bool
	expires   time.Time
}

func (s *Service) handleToken(w http.ResponseWriter, r *http.Request) {
	if !s.exchanges.Spend(httpx.ClientIP(r)) {
		oauthError(w, http.StatusTooManyRequests, "slow_down", "Too many token requests. Try again in a minute.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := r.ParseForm(); err != nil {
		oauthError(w, http.StatusBadRequest, "invalid_request", "The body must be application/x-www-form-urlencoded.")
		return
	}
	if res := r.PostForm.Get("resource"); res != "" && !s.sameResource(res) {
		oauthError(w, http.StatusBadRequest, "invalid_target", "Tokens here are for "+s.Resource()+".")
		return
	}
	switch r.PostForm.Get("grant_type") {
	case "authorization_code":
		s.exchangeCode(w, r)
	case "refresh_token":
		s.refresh(w, r)
	default:
		oauthError(w, http.StatusBadRequest, "unsupported_grant_type", "Use authorization_code or refresh_token.")
	}
}

func (s *Service) exchangeCode(w http.ResponseWriter, r *http.Request) {
	f := r.PostForm
	clientID := clientIDOf(r)
	sum := sha256.Sum256([]byte(f.Get("code")))
	key := hex.EncodeToString(sum[:])
	s.mu.Lock()
	c, ok := s.codes[key]
	delete(s.codes, key) // single use, whatever happens next
	s.mu.Unlock()
	switch {
	case !ok || s.now().After(c.expires):
		oauthError(w, http.StatusBadRequest, "invalid_grant", "The code is unknown, used or expired. Sign in again.")
		return
	case clientID != c.client.ID:
		oauthError(w, http.StatusBadRequest, "invalid_grant", "The code was issued to another client.")
		return
	case f.Get("redirect_uri") != "" && f.Get("redirect_uri") != c.redirect:
		oauthError(w, http.StatusBadRequest, "invalid_grant", "redirect_uri differs from the authorization request.")
		return
	case !verifierMatches(f.Get("code_verifier"), c.challenge):
		oauthError(w, http.StatusBadRequest, "invalid_grant", "The code_verifier does not match the code_challenge.")
		return
	}
	access, accessHash, err := tokens.Mint(tokens.AccessPrefix)
	if err != nil {
		oauthFail(w, s.log, "oauth access mint failed", err)
		return
	}
	refresh, refreshHash, err := tokens.Mint(tokens.RefreshPrefix)
	if err != nil {
		oauthFail(w, s.log, "oauth refresh mint failed", err)
		return
	}
	var canWrite *bool
	if c.write {
		canWrite = &c.write
	}
	err = s.store.WithUserLocked(r.Context(), c.user.ID, func(q *db.Queries) error {
		if _, err := q.CreateConnection(r.Context(), db.CreateConnectionParams{
			UserID: c.user.ID, Name: c.client.Name, TokenHash: refreshHash, CanWrite: canWrite,
			ClientID: &c.client.ID, AccessHash: accessHash, AccessExpiresAt: s.expiry(),
		}); err != nil {
			return err
		}
		return q.TrimConnections(r.Context(), c.user.ID)
	})
	if err != nil {
		oauthFail(w, s.log, "oauth connection save failed", err)
		return
	}
	if s.alarm != nil {
		s.alarm.AppConnected(c.user)
	}
	s.log.Info("oauth app connected", "user", store.UUIDString(c.user.ID), "client", c.client.Name, "write", c.write)
	writeTokens(w, access, refresh, c.write)
}

func (s *Service) refresh(w http.ResponseWriter, r *http.Request) {
	f := r.PostForm
	old := f.Get("refresh_token")
	clientID := clientIDOf(r)
	if !strings.HasPrefix(old, tokens.RefreshPrefix) || clientID == "" {
		oauthError(w, http.StatusBadRequest, "invalid_grant", "The refresh token is not one of ours.")
		return
	}
	access, accessHash, err := tokens.Mint(tokens.AccessPrefix)
	if err != nil {
		oauthFail(w, s.log, "oauth access mint failed", err)
		return
	}
	refresh, refreshHash, err := tokens.Mint(tokens.RefreshPrefix)
	if err != nil {
		oauthFail(w, s.log, "oauth refresh mint failed", err)
		return
	}
	oldHash := sha256.Sum256([]byte(old))
	// ponytail: a refresh token spent twice is refused, not treated as theft
	// that revokes the connection; add reuse detection when a stolen token
	// is a real case.
	write, err := s.store.Queries.RotateConnection(r.Context(), db.RotateConnectionParams{
		NewRefresh: refreshHash, NewAccess: accessHash, AccessExpiresAt: s.expiry(),
		OldRefresh: oldHash[:], ClientID: &clientID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		oauthError(w, http.StatusBadRequest, "invalid_grant", "The connection was removed or has lapsed. Sign in again.")
		return
	}
	if err != nil {
		oauthFail(w, s.log, "oauth refresh failed", err)
		return
	}
	writeTokens(w, access, refresh, write)
}

func (s *Service) handleRevoke(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := r.ParseForm(); err != nil {
		oauthError(w, http.StatusBadRequest, "invalid_request", "The body must be application/x-www-form-urlencoded.")
		return
	}
	clientID := clientIDOf(r)
	hash := sha256.Sum256([]byte(r.PostForm.Get("token")))
	n, err := s.store.Queries.RevokeConnection(r.Context(), db.RevokeConnectionParams{ClientID: &clientID, Hash: hash[:]})
	if err != nil {
		oauthFail(w, s.log, "oauth revoke failed", err)
		return
	}
	if n > 0 {
		s.log.Info("oauth app disconnected by the app", "client", clientID)
	}
	// RFC 7009 §2.2: an unknown token is answered like a revoked one.
	w.WriteHeader(http.StatusOK)
}

// clientIDOf is the form's client_id, or the user half of HTTP Basic for a
// client that sends its id that way; there is no secret to check either way.
func clientIDOf(r *http.Request) string {
	if id := r.PostForm.Get("client_id"); id != "" {
		return id
	}
	id, _, _ := r.BasicAuth()
	return id
}

func (s *Service) expiry() pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: s.now().Add(accessTTL), Valid: true}
}

func writeTokens(w http.ResponseWriter, access, refresh string, write bool) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"access_token":  access,
		"token_type":    "Bearer",
		"expires_in":    int(accessTTL.Seconds()),
		"refresh_token": refresh,
		"scope":         scopeOf(write),
	})
}

func oauthFail(w http.ResponseWriter, log *slog.Logger, what string, err error) {
	log.Error(what, "err", err)
	oauthError(w, http.StatusInternalServerError, "server_error", "WattRoom could not finish that. Try again.")
}

// verifierMatches is PKCE S256 (RFC 7636 §4.6), with the verifier's own
// length and alphabet checked so a short one cannot be guessed.
func verifierMatches(verifier, challenge string) bool {
	if len(verifier) < 43 || len(verifier) > 128 {
		return false
	}
	for _, r := range verifier {
		if (r < 'A' || r > 'Z') && (r < 'a' || r > 'z') && (r < '0' || r > '9') && !strings.ContainsRune("-._~", r) {
			return false
		}
	}
	sum := sha256.Sum256([]byte(verifier))
	return subtle.ConstantTimeCompare([]byte(base64.RawURLEncoding.EncodeToString(sum[:])), []byte(challenge)) == 1
}
