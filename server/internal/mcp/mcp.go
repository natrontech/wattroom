// Package mcp is the coach endpoint (ADR-0017, docs/spec/coach.md): a
// Streamable HTTP MCP server, JSON-RPC over single POST round trips, with no
// sessions and no SSE. It is dual-era: a request carrying 2026-07-28's
// per-request `_meta` is served statelessly by that revision, and an
// `initialize` selects the legacy revisions Claude and the Inspector still
// speak. A caller is a rider's personal token or an app the rider connected
// with a sign-in (internal/oauth); either reads, and one the rider let plan
// also gets the tools that save and plan, which run the app's own handlers.
//
// ponytail: hand-rolled. The protocol surface here is a handful of methods on
// one stateless POST, and the authorization server, the part that is large,
// is no SDK's job. Swap for the official Go SDK if resources, prompts or
// streaming ever land.
package mcp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/natrontech/wattroom/server/internal/budget"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/tokens"
)

const (
	modern = "2026-07-28"
	// What a legacy initialize answers when the client asked for a version
	// this server does not know.
	latestLegacy = "2025-11-25"
)

var (
	legacy = []string{"2025-11-25", "2025-06-18", "2025-03-26"}
	// Every version served, newest first: server/discover's list and the
	// one an unsupported version is answered with.
	supported = append([]string{modern}, legacy...)
)

// instructions is what a model reads about this server before its first call.
const instructions = "WattRoom is the rider's indoor cycling app. These tools read the rider's own " +
	"training (rides, FTP, training load and form, their workout shelf, their plan and their crews' " +
	"sessions) and, when the rider let this connection plan, save and change workouts, lay out their plan " +
	"day by day or a block at a time, and schedule crew sessions. Read get_progression before you plan, so " +
	"targets fit the rider's FTP and form, and list_workouts, so you plan what they have before adding more. " +
	"Targets are fractions of FTP. What you create shows in WattRoom at once, marked as yours, and the rider " +
	"can remove it there. A change or removal answers what it replaced, so you can undo it. A ride on an " +
	"outdoor route reads as `Route ride` with its km and climbing: never ask where it was."

type TokenSource interface {
	// CoachFromRequest is the rider behind a bearer token: a personal token
	// or a connected app's access token.
	CoachFromRequest(r *http.Request) (tokens.Coach, bool)
}

const (
	// Per account a minute (#1758): a tool call touches the token's row and
	// may scan a year of rides. The sign-in ceiling for the 401 path.
	callsPerWindow     = 60
	strangersPerWindow = 30
	callTimeout        = 10 * time.Second
)

type Service struct {
	calls     *budget.Budget[string]
	strangers *budget.Budget[string]
	store     *store.Store
	tokens    TokenSource
	// The app's own mux: a planning tool serves the request a rider's click
	// would send, so every check, ceiling and mail is the app's (#4207).
	api http.Handler
	log *slog.Logger
	// Where a 401 points an app to sign the rider in (RFC 9728), and the
	// app's own origin, the one browser origin besides loopback let in.
	metadata, origin string
}

// New serves /mcp. metadataURL is the protected-resource metadata of the
// authorization server in front of it (oauth.Service.ResourceMetadataURL).
func New(st *store.Store, tokens TokenSource, api http.Handler, metadataURL string, log *slog.Logger) *Service {
	s := &Service{store: st, tokens: tokens, api: api, log: log, metadata: metadataURL,
		calls: budget.New[string](callsPerWindow, time.Minute), strangers: budget.New[string](strangersPerWindow, time.Minute)}
	if u, err := url.Parse(metadataURL); err == nil {
		s.origin = u.Scheme + "://" + u.Host
	}
	return s
}

func (s *Service) Register(mux *http.ServeMux) {
	// GET and DELETE answer 405 from the mux: no stream, no session.
	mux.HandleFunc("POST /mcp", s.handle)
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
}

type rpcParams struct {
	Name      string          `json:"name"`
	Arguments json.RawMessage `json:"arguments"`
	// A legacy initialize's ask.
	ProtocolVersion string `json:"protocolVersion"`
	Meta            struct {
		Version string `json:"io.modelcontextprotocol/protocolVersion"`
	} `json:"_meta"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

func (s *Service) handle(w http.ResponseWriter, r *http.Request) {
	// DNS rebinding (the transport's MUST): a browser page may call only
	// from the app's own origin or a developer's loopback tool.
	if !s.originAllowed(r.Header.Get("Origin")) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Calls from this page's origin are refused.")
		return
	}
	coach, ok := s.tokens.CoachFromRequest(r)
	if !ok {
		// A guess at a token spends the address's window (#1758).
		if s.strangers != nil && !s.strangers.Spend(httpx.ClientIP(r)) {
			httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Too many tries from this address. Give it a minute.")
			return
		}
		s.challenge(w, r)
		return
	}
	user := coach.User
	// Every call touches the token's row and may scan a year of rides: a
	// read token was a write amplifier with no ceiling (#1758).
	if s.calls != nil && !s.calls.Spend(store.UUIDString(user.ID)) {
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Too many calls in one minute. Give it a moment.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	var req rpcRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var tooBig *http.MaxBytesError
		switch {
		case errors.As(err, &tooBig):
			s.reply(w, http.StatusOK, nil, nil, &rpcError{Code: -32600, Message: "request too large"})
		case isBatch(err):
			// Batching left the protocol in 2025-06-18; refusing is right, and
			// -32600 says what was wrong with the request.
			s.reply(w, http.StatusOK, nil, nil, &rpcError{Code: -32600, Message: "batch requests are not supported"})
		default:
			s.reply(w, http.StatusOK, nil, nil, &rpcError{Code: -32700, Message: "parse error"})
		}
		return
	}
	// Notifications (no id) are acknowledged and dropped: nothing stateful
	// lives here to receive them.
	if len(req.ID) == 0 || string(req.ID) == "null" {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	var params rpcParams
	paramsErr := json.Unmarshal(req.Params, &params)
	if len(req.Params) == 0 {
		paramsErr = nil
	}

	version := params.Meta.Version
	header := r.Header.Get("MCP-Protocol-Version")
	isModern := version == modern
	switch {
	case version != "" && !slices.Contains(supported, version):
		s.unsupported(w, req.ID, version)
		return
	case version == "" && header != "" && !slices.Contains(legacy, header):
		// A legacy client names its negotiated version in the header alone.
		s.unsupported(w, req.ID, header)
		return
	case isModern:
		// The headers mirror the body for intermediaries; one that differs
		// is refused, never trusted (Server Validation).
		if mismatch := mismatched(r, req, params, version); mismatch != "" {
			s.reply(w, http.StatusBadRequest, req.ID, nil, &rpcError{Code: -32020, Message: "Header mismatch: " + mismatch})
			return
		}
	}

	var result map[string]any
	switch req.Method {
	case "initialize":
		if isModern {
			s.reply(w, http.StatusNotFound, req.ID, nil, &rpcError{Code: -32601, Message: "method not found: 2026-07-28 has no initialize"})
			return
		}
		negotiated := params.ProtocolVersion
		if !slices.Contains(legacy, negotiated) {
			negotiated = latestLegacy
		}
		result = map[string]any{
			"protocolVersion": negotiated,
			"capabilities":    capabilities,
			"serverInfo":      serverInfo,
			"instructions":    instructions,
		}
	case "server/discover":
		result = map[string]any{
			"supportedVersions": supported,
			"capabilities":      capabilities,
			"_meta":             map[string]any{"io.modelcontextprotocol/serverInfo": serverInfo},
			"instructions":      instructions,
			"ttlMs":             int64(time.Hour / time.Millisecond),
			"cacheScope":        "public",
		}
	case "ping":
		result = map[string]any{}
	case "tools/list":
		// A connection is not shown tools it may not call (#4207), so the
		// list is the caller's own.
		result = map[string]any{"tools": listFor(coach.Write)}
		if isModern {
			result["ttlMs"], result["cacheScope"] = int64(5*time.Minute/time.Millisecond), "private"
		}
	case "tools/call":
		if paramsErr != nil {
			s.reply(w, http.StatusOK, req.ID, nil, &rpcError{Code: -32602, Message: "invalid params"})
			return
		}
		t, found := toolNamed(params.Name)
		if !found {
			s.reply(w, http.StatusOK, req.ID, nil, &rpcError{Code: -32602, Message: "unknown tool: " + params.Name})
			return
		}
		// A tool runs for as long as the database takes otherwise (#1758).
		ctx, cancel := context.WithTimeout(r.Context(), callTimeout)
		defer cancel()
		result = s.call(ctx, coach, t, params.Arguments)
	default:
		status := http.StatusOK
		if isModern {
			status = http.StatusNotFound
		}
		s.reply(w, status, req.ID, nil, &rpcError{Code: -32601, Message: "method not found"})
		return
	}
	if isModern {
		result["resultType"] = "complete"
	}
	s.reply(w, http.StatusOK, req.ID, result, nil)
}

var (
	capabilities = map[string]any{"tools": map[string]any{"listChanged": false}}
	serverInfo   = map[string]any{"name": "wattroom", "title": "WattRoom", "version": "1"}
)

// call runs one tool and answers its result. A refusal the model can act on,
// a bad argument or a check the app made, is a tool error it reads
// (isError), never a protocol error: that is how it corrects the call.
func (s *Service) call(ctx context.Context, coach tokens.Coach, t tool, args json.RawMessage) map[string]any {
	if t.write && !coach.Write {
		if coach.App != "" {
			return toolError("This connection only reads. To let it plan, remove WattRoom from this app, " +
				"add it again and leave Let it plan on when you allow it.")
		}
		return toolError("This token only reads. The rider creates one with Let it plan workouts ticked " +
			"under Settings, Data, Coach access.")
	}
	if t.write {
		// What it saves carries the coach's name, so the rider sees where it came from.
		name := coach.App
		if name == "" {
			name = "your coach"
		}
		ctx = tokens.AsCoach(ctx, name)
	}
	payload, err := t.run(s, ctx, coach.User, args)
	var invalid errInvalidParams
	switch {
	case errors.As(err, &invalid):
		return toolError(string(invalid))
	case err != nil:
		s.log.Error("mcp tool failed", "tool", t.Name, "user", store.UUIDString(coach.User.ID), "err", err)
		return toolError("WattRoom could not do that just now. Try again in a moment.")
	}
	text, err := json.Marshal(payload)
	if err != nil {
		s.log.Error("mcp tool answer", "tool", t.Name, "err", err)
		return toolError("WattRoom could not do that just now. Try again in a moment.")
	}
	if t.write {
		// What an app changed in a rider's account, for the operator to
		// read back. The app's name is what it called itself.
		s.log.Info("mcp write", "tool", t.Name, "user", store.UUIDString(coach.User.ID), "app", coach.App)
	}
	return map[string]any{"content": []map[string]any{{"type": "text", "text": string(text)}}}
}

func toolError(message string) map[string]any {
	return map[string]any{"content": []map[string]any{{"type": "text", "text": message}}, "isError": true}
}

// challenge is the 401 that starts an app's sign-in: the metadata URL says
// where WattRoom's authorization server is, the scope what to ask for.
func (s *Service) challenge(w http.ResponseWriter, r *http.Request) {
	value := `Bearer resource_metadata="` + s.metadata + `", scope="read write"`
	if r.Header.Get("Authorization") != "" {
		// A token that was presented and is no longer good: an app refreshes
		// on this rather than signing the rider in again.
		value = `Bearer error="invalid_token", resource_metadata="` + s.metadata + `", scope="read write"`
	}
	w.Header().Set("WWW-Authenticate", value)
	httpx.WriteError(w, http.StatusUnauthorized, "unauthorized",
		"Sign in to WattRoom from the app you are connecting, or send a personal token from Settings › Data as a bearer token.")
}

func (s *Service) unsupported(w http.ResponseWriter, id json.RawMessage, requested string) {
	s.reply(w, http.StatusBadRequest, id, nil, &rpcError{Code: -32022, Message: "Unsupported protocol version",
		Data: map[string]any{"supported": supported, "requested": requested}})
}

// mismatched names the first request header that disagrees with the body,
// or "" when they agree.
func mismatched(r *http.Request, req rpcRequest, params rpcParams, version string) string {
	if r.Header.Get("MCP-Protocol-Version") != version {
		return "MCP-Protocol-Version does not match the body's protocol version"
	}
	if r.Header.Get("Mcp-Method") != req.Method {
		return "Mcp-Method does not match the body's method"
	}
	if req.Method == "tools/call" {
		if name, ok := decodeHeader(r.Header.Get("Mcp-Name")); !ok || name != params.Name {
			return "Mcp-Name does not match the body's tool name"
		}
	}
	return ""
}

// decodeHeader undoes the transport's base64 sentinel, =?base64?...?=.
func decodeHeader(v string) (string, bool) {
	inner, ok := strings.CutPrefix(v, "=?base64?")
	if !ok {
		return v, true
	}
	inner, ok = strings.CutSuffix(inner, "?=")
	if !ok {
		return v, true
	}
	raw, err := base64.StdEncoding.DecodeString(inner)
	return string(raw), err == nil
}

func (s *Service) originAllowed(origin string) bool {
	if origin == "" || origin == s.origin {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	host := u.Hostname()
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// isBatch says whether the body began a JSON array: a batch, which the
// protocol no longer has.
func isBatch(err error) bool {
	var ute *json.UnmarshalTypeError
	return errors.As(err, &ute) && ute.Value == "array"
}

func (s *Service) reply(w http.ResponseWriter, status int, id json.RawMessage, result any, rpcErr *rpcError) {
	// "id": null when the request's id could not be read (JSON-RPC 2.0 §5).
	body := map[string]any{"jsonrpc": "2.0", "id": nil}
	if id != nil {
		body["id"] = id
	}
	if rpcErr != nil {
		body["error"] = rpcErr
	} else {
		body["result"] = result
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		s.log.Warn("mcp write failed", "err", err)
	}
}
