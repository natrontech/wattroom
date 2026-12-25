package chat

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/natrontech/wattroom/server/internal/store"
)

// Taking an announcement down is the owner's and the admins', as putting it up
// is: the line stays in the chat, the crew's Board falls back to the next one
// up, and whoever may enter the channel hears of it.
func TestTakingAnAnnouncementDown(t *testing.T) {
	w := channelSetup(t)
	up := func(channel, line string) {
		t.Helper()
		id := w.say(t, "bob", channel, line)
		if status, body := send(t, w.mux, http.MethodPut, "alice", "/api/channels/"+channel+"/announcement",
			fmt.Sprintf(`{"messageId":%q}`, id)); status != http.StatusOK {
			t.Fatalf("mark %q: %d %v", line, status, body)
		}
	}
	board := func(who string) (int, any) {
		t.Helper()
		status, body := send(t, w.mux, http.MethodGet, who, "/api/crews/"+store.UUIDString(w.crew)+"/announcement", "")
		return status, body["text"]
	}
	up(w.open, "Saturday is the long one")
	up(w.private, "coaches meet at six")

	pings := w.pings()
	for _, c := range []struct {
		who, channel, code string
		status             int
	}{
		{"bob", w.open, "forbidden", http.StatusForbidden},
		{"bob", w.private, "forbidden", http.StatusForbidden},
		// A channel the caller may not enter does not say it is there.
		{"cara", w.private, "not_found", http.StatusNotFound},
		{"dave", w.open, "not_found", http.StatusNotFound},
		{"alice", w.voice, "", http.StatusNotFound},
		{"", w.open, "unauthorized", http.StatusUnauthorized},
	} {
		status, body := del(t, w.mux, c.who, "/api/channels/"+c.channel+"/announcement")
		if status != c.status || c.code != "" && body["error"] != c.code {
			t.Errorf("%q takes one down: %d %v, want %d %s", c.who, status, body, c.status, c.code)
		}
	}
	if status, text := board("bob"); status != http.StatusOK || text != "coaches meet at six" {
		t.Errorf("after the refusals the Board leads with %v (%d)", text, status)
	}
	if got := w.pings(); got != pings {
		t.Errorf("a refusal pinged the channel: %d pings, want %d", got, pings)
	}

	// An admin takes the private one down: bob's Board falls back to the open one.
	w.setRole(t, "cara", "admin")
	if status, body := del(t, w.mux, "cara", "/api/channels/"+w.private+"/announcement"); status != http.StatusNoContent {
		t.Fatalf("an admin takes one down: %d %v", status, body)
	}
	if got, want := w.lobby.lastAudience(w.users), []string{"alice", "bob", "cara"}; !slices.Equal(got, want) {
		t.Errorf("told %v, want %v", got, want)
	}
	if status, text := board("bob"); status != http.StatusOK || text != "Saturday is the long one" {
		t.Errorf("bob's Board leads with %v (%d), want the one still up", text, status)
	}
	if got := w.lines(t, "bob", w.private); !slices.Contains(got, "coaches meet at six") {
		t.Errorf("the line itself went with it: %v", got)
	}

	// Twice is the same as once, and with none up the Board says so.
	for range 2 {
		if status, body := del(t, w.mux, "alice", "/api/channels/"+w.open+"/announcement"); status != http.StatusNoContent {
			t.Fatalf("the owner takes one down: %d %v", status, body)
		}
	}
	if status, text := board("bob"); status != http.StatusNoContent || text != nil {
		t.Errorf("with none up the Board answers %d %v, want 204", status, text)
	}
	if status, _ := board("dave"); status != http.StatusNotFound {
		t.Errorf("a stranger reads the crew's Board: %d, want 404", status)
	}
}
