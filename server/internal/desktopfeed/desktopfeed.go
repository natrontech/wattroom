// Package desktopfeed serves the desktop app's newest release from this
// origin (#296, ADR-0037). Home and /download used to ask api.github.com
// from the browser on every load, and riders behind one address (a home, an
// office) shared GitHub's 60 requests an hour: past it the page logged a 403
// and said there was no build. The server asks instead, at most once per
// refreshEvery, and only when a page wants it, so a box nobody opens the
// download page on never calls GitHub.
package desktopfeed

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/natrontech/wattroom/server/internal/httpx"
)

// releasesURL is the releases repo's newest release (desktop-release.yml).
const releasesURL = "https://api.github.com/repos/natrontech/wattroom-releases/releases/latest"

// refreshEvery is how long one answer from GitHub stands. A release is cut a
// few times a month, so ten minutes late is never noticed.
const refreshEvery = 10 * time.Minute

// release is the part of GitHub's release JSON the page reads, under
// GitHub's own names, so web/src/lib/desktop.ts parses it as it did.
type release struct {
	TagName string  `json:"tag_name"`
	HTMLURL string  `json:"html_url"`
	Assets  []asset `json:"assets"`
}

type asset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
	Size int64  `json:"size"`
}

// Feed is the cached release. The zero value is not usable: New it.
type Feed struct {
	url    string
	token  string
	client *http.Client
	now    func() time.Time
	log    *slog.Logger

	mu sync.Mutex
	// The last release GitHub answered with, nil when it said there is none.
	latest *release
	// When GitHub was last asked, and whether that failed.
	asked  time.Time
	failed bool
}

// New is the feed. token is WATTROOM_GITHUB_TOKEN, empty without one: GitHub
// gives a token its own, larger allowance.
func New(token string, log *slog.Logger) *Feed {
	return &Feed{url: releasesURL, token: token, client: &http.Client{Timeout: 10 * time.Second}, now: time.Now, log: log}
}

// Register mounts the feed. Public: /download is a public page.
func (f *Feed) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/desktop/release", f.handle)
}

func (f *Feed) handle(w http.ResponseWriter, r *http.Request) {
	// Not the request's own cancel: a rider leaving the page mid-fetch must
	// not cache a failure for everyone else.
	latest, failed := f.read(context.WithoutCancel(r.Context()))
	switch {
	case latest != nil:
		w.Header().Set("Cache-Control", "public, max-age=600")
		httpx.WriteJSON(w, http.StatusOK, latest)
	case failed:
		httpx.WriteError(w, http.StatusServiceUnavailable, "internal_error",
			"The desktop app's release could not be checked just now. Try again later.")
	default:
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No desktop build has been published yet.")
	}
}

// read is the release, asking GitHub first when the last answer is older
// than refreshEvery. A failed ask keeps the last release it had. Requests
// that arrive during an ask wait for it rather than asking again.
func (f *Feed) read(ctx context.Context) (*release, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.asked.IsZero() && f.now().Sub(f.asked) < refreshEvery {
		return f.latest, f.failed
	}
	f.asked = f.now()
	latest, err := f.fetch(ctx)
	f.failed = err != nil
	if err != nil {
		f.log.Warn("desktop release feed unavailable", "err", err)
		return f.latest, f.failed
	}
	f.latest = latest
	return f.latest, false
}

// fetch asks GitHub once. A 404 is no release yet: nil, no error.
func (f *Feed) fetch(ctx context.Context) (*release, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, f.url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	if f.token != "" {
		req.Header.Set("Authorization", "Bearer "+f.token)
	}
	res, err := f.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode == http.StatusNotFound {
		return nil, nil
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("github answered %s", res.Status)
	}
	var out release
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}
