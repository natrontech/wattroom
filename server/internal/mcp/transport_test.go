package mcp

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// modernCall is one 2026-07-28 request: the version in params._meta and the
// headers that mirror the body. edit changes the request before it goes.
func modernCall(t *testing.T, mux *http.ServeMux, method, params string, edit func(*http.Request)) (int, map[string]any) {
	t.Helper()
	meta := `"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"test","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}}`
	if params == "" {
		params = "{" + meta + "}"
	} else {
		params = strings.TrimSuffix(params, "}") + "," + meta + "}"
	}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/mcp",
		strings.NewReader(`{"jsonrpc":"2.0","id":7,"method":"`+method+`","params":`+params+`}`))
	req.Header.Set("Authorization", "Bearer wrt_plan")
	req.Header.Set("MCP-Protocol-Version", "2026-07-28")
	req.Header.Set("Mcp-Method", method)
	var named struct {
		Name string `json:"name"`
	}
	if json.Unmarshal([]byte(params), &named) == nil && named.Name != "" {
		req.Header.Set("Mcp-Name", named.Name)
	}
	if edit != nil {
		edit(req)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

// A 2026-07-28 client is served statelessly: discover names every version
// and the server, each result says it is complete, a list carries its cache
// hints, and a tool runs with no initialize first.
func TestModernRequestsAreServedStatelessly(t *testing.T) {
	mux, _, _ := setup(t)

	code, body := modernCall(t, mux, "server/discover", "", nil)
	result, _ := body["result"].(map[string]any)
	versions, _ := result["supportedVersions"].([]any)
	meta, _ := result["_meta"].(map[string]any)
	if code != http.StatusOK || result["resultType"] != "complete" || len(versions) != len(supported) ||
		versions[0] != modern || meta["io.modelcontextprotocol/serverInfo"] == nil || result["cacheScope"] != "public" {
		t.Fatalf("discover: %d %v", code, body)
	}

	_, body = modernCall(t, mux, "tools/list", "", nil)
	result, _ = body["result"].(map[string]any)
	list, _ := result["tools"].([]any)
	if len(list) != len(tools) || result["resultType"] != "complete" || result["cacheScope"] != "private" || result["ttlMs"] == nil {
		t.Fatalf("tools/list: %v", body)
	}
	for _, entry := range list {
		e, _ := entry.(map[string]any)
		hints, _ := e["annotations"].(map[string]any)
		if _, has := hints["destructiveHint"]; !has || e["title"] == "" {
			t.Errorf("%v has no title or leaves destructiveHint to its default of true", e["name"])
		}
	}

	_, body = modernCall(t, mux, "tools/call", `{"name":"get_progression","arguments":{}}`, nil)
	result, _ = body["result"].(map[string]any)
	if result["resultType"] != "complete" || result["isError"] == true {
		t.Fatalf("tools/call: %v", body)
	}
}

// The modern refusals a dual-era client keys its fallback on: a version the
// server does not speak lists the ones it does, a header that disagrees with
// the body is -32020, an unknown method is a 404, never a legacy 200.
func TestModernRefusals(t *testing.T) {
	mux, _, _ := setup(t)
	for _, tc := range []struct {
		name   string
		method string
		params string
		edit   func(*http.Request)
		status int
		code   float64
	}{
		{"an unknown method", "resources/list", "", nil, http.StatusNotFound, -32601},
		{"initialize", "initialize", "", nil, http.StatusNotFound, -32601},
		{"no version header", "tools/list", "", func(r *http.Request) { r.Header.Del("MCP-Protocol-Version") }, http.StatusBadRequest, -32020},
		{"another method in the header", "tools/list", "", func(r *http.Request) { r.Header.Set("Mcp-Method", "tools/call") }, http.StatusBadRequest, -32020},
		{"another tool in the header", "tools/call", `{"name":"list_rides"}`,
			func(r *http.Request) { r.Header.Set("Mcp-Name", "create_workout") }, http.StatusBadRequest, -32020},
		{"no tool header", "tools/call", `{"name":"list_rides"}`,
			func(r *http.Request) { r.Header.Del("Mcp-Name") }, http.StatusBadRequest, -32020},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, body := modernCall(t, mux, tc.method, tc.params, tc.edit)
			if code, _ := rpcErr(body); status != tc.status || code != tc.code {
				t.Fatalf("got %d %v, want %d with %v", status, body, tc.status, tc.code)
			}
		})
	}

	// A base64-encoded name is decoded before it is compared.
	_, body := modernCall(t, mux, "tools/call", `{"name":"list_rides"}`, func(r *http.Request) {
		r.Header.Set("Mcp-Name", "=?base64?"+base64.StdEncoding.EncodeToString([]byte("list_rides"))+"?=")
	})
	if _, msg := rpcErr(body); msg != "" {
		t.Fatalf("an encoded Mcp-Name: %v", body)
	}

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/mcp", strings.NewReader(
		`{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"1900-01-01"}}}`))
	req.Header.Set("Authorization", "Bearer wrt_ok")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	var out struct {
		Error struct {
			Code int `json:"code"`
			Data struct {
				Supported []string `json:"supported"`
				Requested string   `json:"requested"`
			} `json:"data"`
		} `json:"error"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if rec.Code != http.StatusBadRequest || out.Error.Code != -32022 || out.Error.Data.Requested != "1900-01-01" || len(out.Error.Data.Supported) == 0 {
		t.Fatalf("an unknown version: %d %s", rec.Code, rec.Body)
	}
}

// The 401 is where a connection starts: it points the app at the
// authorization server's metadata and asks for both scopes, and a token that
// was presented and failed says so, which an app refreshes on.
func TestTheChallengeNamesTheAuthorizationServer(t *testing.T) {
	mux, _, _ := setup(t)
	for _, auth := range []string{"", "Bearer wra_expired"} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		challenge := rec.Header().Get("WWW-Authenticate")
		if rec.Code != http.StatusUnauthorized || !strings.Contains(challenge, `resource_metadata="`+metadataURL+`"`) ||
			!strings.Contains(challenge, `scope="read write"`) || strings.Contains(challenge, "invalid_token") != (auth != "") {
			t.Errorf("auth %q: %d %q", auth, rec.Code, challenge)
		}
	}
}

// A browser page on another origin is refused before its token is read (DNS
// rebinding); the app's own origin and a developer's loopback tool are not.
// No stream and no session: GET and DELETE are 405.
func TestOriginsAndMethods(t *testing.T) {
	mux, _, _ := setup(t)
	for origin, want := range map[string]int{
		"https://evil.example":   http.StatusForbidden,
		"https://wattroom.test":  http.StatusOK,
		"http://localhost:6274":  http.StatusOK,
		"http://127.0.0.1:6274":  http.StatusOK,
		"https://wattroom.test.": http.StatusForbidden,
	} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"ping"}`))
		req.Header.Set("Authorization", "Bearer wrt_ok")
		req.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("origin %s: %d, want %d", origin, rec.Code, want)
		}
	}
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), method, "/mcp", nil))
		if rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s: %d, want 405", method, rec.Code)
		}
	}
}

// A legacy client asking for a version this server does not know is offered
// the newest legacy one; one naming an unknown version in its header after
// that is refused with the list.
func TestLegacyNegotiation(t *testing.T) {
	mux, _, _ := setup(t)
	_, body := rpc(t, mux, "Bearer wrt_ok", `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}`)
	if result, _ := body["result"].(map[string]any); result["protocolVersion"] != latestLegacy {
		t.Fatalf("initialize 2024-11-05: %v", body)
	}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
	req.Header.Set("Authorization", "Bearer wrt_ok")
	req.Header.Set("MCP-Protocol-Version", "2024-01-01")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "-32022") {
		t.Fatalf("an unknown legacy header: %d %s", rec.Code, rec.Body)
	}
}
