package desktopfeed

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

// github is the releases repo as the feed reaches it: it counts the asks and
// answers whatever status and body the test sets.
type github struct {
	mu     sync.Mutex
	asks   int
	status int
	body   string
}

func (g *github) set(status int, body string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.status, g.body = status, body
}

func (g *github) asked() int {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.asks
}

func (g *github) ServeHTTP(w http.ResponseWriter, _ *http.Request) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.asks++
	w.WriteHeader(g.status)
	_, _ = io.WriteString(w, g.body)
}

// What GitHub's releases/latest answers, with fields the page never reads.
const fromGitHub = `{"tag_name":"desktop-v2026.11.3","html_url":"https://github.com/natrontech/wattroom-releases/releases/tag/desktop-v2026.11.3",
"body":"notes nobody asked for","author":{"login":"someone"},
"assets":[{"name":"WattRoom-2026.11.3-mac-arm64.dmg","browser_download_url":"https://example.test/a.dmg","size":128377524,"uploader":{"login":"someone"}}]}`

func TestTheFeedAsksGitHubOncePerWindow(t *testing.T) {
	gh := &github{}
	gh.set(http.StatusOK, fromGitHub)
	upstream := httptest.NewServer(gh)
	t.Cleanup(upstream.Close)

	clock := time.Unix(1_800_000_000, 0)
	f := New("", slog.New(slog.DiscardHandler))
	f.url, f.now = upstream.URL, func() time.Time { return clock }
	mux := http.NewServeMux()
	f.Register(mux)
	get := func() (int, map[string]any) {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/desktop/release", nil))
		var out map[string]any
		_ = json.NewDecoder(w.Body).Decode(&out)
		return w.Code, out
	}

	status, body := get()
	if status != http.StatusOK || body["tag_name"] != "desktop-v2026.11.3" {
		t.Fatalf("first read: %d %v", status, body)
	}
	if _, extra := body["body"]; extra {
		t.Errorf("the answer carries GitHub's fields the page never reads: %v", body)
	}
	assets, _ := body["assets"].([]any)
	if a, _ := assets[0].(map[string]any); len(assets) != 1 || a["browser_download_url"] != "https://example.test/a.dmg" || a["size"] != float64(128377524) {
		t.Fatalf("assets: %v", assets)
	}

	for range 5 {
		get()
	}
	if n := gh.asked(); n != 1 {
		t.Fatalf("GitHub asked %d times inside one window, want once", n)
	}

	// The next window: GitHub is down, and the last release still answers.
	clock = clock.Add(refreshEvery)
	gh.set(http.StatusForbidden, `{"message":"API rate limit exceeded"}`)
	if status, body := get(); status != http.StatusOK || body["tag_name"] != "desktop-v2026.11.3" {
		t.Fatalf("GitHub down: %d %v, want the last release", status, body)
	}
	if n := gh.asked(); n != 2 {
		t.Fatalf("GitHub asked %d times after the window, want twice", n)
	}
}

func TestTheFeedSaysWhenThereIsNoRelease(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		want   int
		code   string
	}{
		{"no release yet", http.StatusNotFound, http.StatusNotFound, "not_found"},
		{"GitHub down and nothing kept", http.StatusBadGateway, http.StatusServiceUnavailable, "internal_error"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gh := &github{}
			gh.set(tc.status, `{"message":"Not Found"}`)
			upstream := httptest.NewServer(gh)
			t.Cleanup(upstream.Close)
			f := New("", slog.New(slog.DiscardHandler))
			f.url = upstream.URL
			w := httptest.NewRecorder()
			f.handle(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/desktop/release", nil))
			var out map[string]any
			_ = json.NewDecoder(w.Body).Decode(&out)
			if w.Code != tc.want || out["error"] != tc.code || out["message"] == "" {
				t.Fatalf("%d %v, want %d %s with a message", w.Code, out, tc.want, tc.code)
			}
		})
	}
}
