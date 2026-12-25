package feedback

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"
)

// fakeGitHub answers the calls an issuer makes. Its search knows only
// what is in `indexed`: the real one takes a while to learn of a new issue.
type fakeGitHub struct {
	mu         sync.Mutex
	indexed    string // the search's answer, "" for no match
	searchCode int
	created    []map[string]any
	comments   map[string][]string // issue path → bodies
	queries    []string
	closed     bool
}

func (f *fakeGitHub) RoundTrip(r *http.Request) (*http.Response, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	w := httptest.NewRecorder()
	var sent map[string]any
	if r.Body != nil {
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &sent)
	}
	switch {
	case r.Header.Get("Authorization") != "Bearer tok":
		w.WriteHeader(http.StatusUnauthorized)
	case r.URL.Path == "/search/issues":
		f.queries = append(f.queries, r.URL.Query().Get("q"))
		if f.searchCode != 0 {
			w.WriteHeader(f.searchCode)
		}
		_, _ = io.WriteString(w, `{"items":[`+f.indexed+`]}`)
	case r.URL.Path == "/repos/o/r/issues":
		f.created = append(f.created, sent)
		n := len(f.created)
		w.WriteHeader(http.StatusCreated)
		_, _ = fmt.Fprintf(w, `{"number":%d,"html_url":"https://gh/%d"}`, n, n)
	case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/repos/o/r/issues/"):
		state := "open"
		if f.closed {
			state = "closed"
		}
		_, _ = fmt.Fprintf(w, `{"state":%q}`, state)
	case strings.HasSuffix(r.URL.Path, "/comments"):
		body, _ := sent["body"].(string)
		f.comments[r.URL.Path] = append(f.comments[r.URL.Path], body)
		w.WriteHeader(http.StatusCreated)
	default:
		w.WriteHeader(http.StatusNotFound)
	}
	return w.Result(), nil
}

func fakeIssuer() (*GitHubIssuer, *fakeGitHub) {
	hub := &fakeGitHub{comments: map[string][]string{}}
	return &GitHubIssuer{token: "tok", repo: "o/r", http: &http.Client{Transport: hub}}, hub
}

func TestAReportOpensALabelledIssue(t *testing.T) {
	g, hub := fakeIssuer()
	url, err := g.FileOrComment("abc", "feedback: it broke", "the details")
	if err != nil || url != "https://gh/1" {
		t.Fatalf("got %q, %v", url, err)
	}
	if want := `repo:o/r is:issue is:open label:feedback "fp:abc"`; hub.queries[0] != want {
		t.Errorf("searched %q, want %q", hub.queries[0], want)
	}
	issue := hub.created[0]
	if issue["title"] != "feedback: it broke" || issue["body"] != "<!-- fp:abc -->\nthe details" ||
		fmt.Sprint(issue["labels"]) != "[feedback]" {
		t.Errorf("filed %v", issue)
	}
}

func TestAReportJoinsTheOpenIssueTheSearchFinds(t *testing.T) {
	g, hub := fakeIssuer()
	hub.indexed = `{"number":41,"html_url":"https://gh/41"}`
	url, err := g.FileOrComment("abc", "title", "again")
	if err != nil || url != "https://gh/41" {
		t.Fatalf("got %q, %v", url, err)
	}
	if len(hub.created) != 0 {
		t.Errorf("opened %d issues beside the open one", len(hub.created))
	}
	if got := hub.comments["/repos/o/r/issues/41/comments"]; len(got) != 1 || !strings.Contains(got[0], "again") {
		t.Errorf("comments %q", got)
	}
}

// The case Fingerprint exists for: a bad interval in a group ride. Everyone
// flags it in the same minute, before the search has heard of the first issue.
func TestAGroupRidesReportsAreOneIssue(t *testing.T) {
	g, hub := fakeIssuer()
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			if url, err := g.FileOrComment("abc", "title", "body"); err != nil || url != "https://gh/1" {
				t.Errorf("got %q, %v", url, err)
			}
		})
	}
	wg.Wait()
	if len(hub.created) != 1 || len(hub.comments["/repos/o/r/issues/1/comments"]) != 7 {
		t.Errorf("%d issues and %d comments, want 1 and 7", len(hub.created), len(hub.comments["/repos/o/r/issues/1/comments"]))
	}
	if url, _ := g.FileOrComment("other", "title", "body"); url != "https://gh/2" {
		t.Errorf("another error went to %q", url)
	}
}

// Past the search's delay its answer counts again, so a report after the
// issue was closed opens a new one instead of a comment nobody reads.
func TestAnOldIssueIsLookedUpAgain(t *testing.T) {
	g, hub := fakeIssuer()
	_, _ = g.FileOrComment("abc", "title", "body")
	g.filed["abc"] = filedIssue{number: 1, url: "https://gh/1", at: time.Now().Add(-searchLag - time.Second)}
	if url, err := g.FileOrComment("abc", "title", "body"); err != nil || url != "https://gh/2" {
		t.Errorf("got %q, %v; want a new issue", url, err)
	}
	if len(hub.queries) != 2 {
		t.Errorf("%d searches, want 2", len(hub.queries))
	}
}

func TestAnIssueClosedInTheMeantimeIsNotCommentedOn(t *testing.T) {
	g, hub := fakeIssuer()
	_, _ = g.FileOrComment("abc", "title", "body")
	hub.closed = true
	if url, err := g.FileOrComment("abc", "title", "body"); err != nil || url != "https://gh/2" {
		t.Errorf("got %q, %v; want a new issue", url, err)
	}
}

// A search that refuses (its rate limit is lower than the rest) must not cost
// the report: a duplicate is better than nothing.
func TestARefusedSearchStillFiles(t *testing.T) {
	g, hub := fakeIssuer()
	hub.searchCode = http.StatusForbidden
	if url, err := g.FileOrComment("abc", "title", "body"); err != nil || url != "https://gh/1" {
		t.Errorf("got %q, %v", url, err)
	}
}

func TestARefusedIssueIsAnError(t *testing.T) {
	g, _ := fakeIssuer()
	g.token = "expired"
	if url, err := g.FileOrComment("abc", "title", "body"); err == nil || url != "" {
		t.Errorf("got %q, %v; want an error", url, err)
	}
}

func TestATitleIsNeverCutInsideALetter(t *testing.T) {
	got := firstLine("a" + strings.Repeat("ü", 100))
	if !utf8.ValidString(got) || utf8.RuneCountInString(got) != 80 {
		t.Errorf("%d letters, valid %v: %q", utf8.RuneCountInString(got), utf8.ValidString(got), got)
	}
}
