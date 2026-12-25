package channels

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/natrontech/wattroom/server/internal/av"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
)

// A crew session's socket stands behind AuthorizeCrew: the crew's people and
// nobody else.
func TestAuthorizeCrewIsTheCrewSessionsGate(t *testing.T) {
	h := setup(t)
	elsewhere := setup(t).crew

	for _, c := range []struct {
		who, id, role string
		err           error
	}{
		{"alice", h.crew, "owner", nil},
		{"dave", h.crew, "admin", nil},
		{"bob", h.crew, "member", nil},
		// Any casing of the id is the same crew, so the same rooms.
		{"bob", strings.ToUpper(h.crew), "member", nil},
		{"erin", h.crew, "", av.ErrNotMember},
		{"carol", h.crew, "", av.ErrNotMember},
		{"alice", elsewhere, "", av.ErrNotMember},
		{"alice", "not-a-uuid", "", av.ErrNotMember},
		{"", h.crew, "", av.ErrNoSession},
	} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
		req.Header.Set("X-Test-User", c.who)
		rider, canonical, err := h.svc.AuthorizeCrew(req, c.id)
		if !errors.Is(err, c.err) {
			t.Errorf("%s into %s: err %v, want %v", c.who, c.id, err, c.err)
			continue
		}
		if c.err != nil {
			if rider.ID != "" || canonical != "" {
				t.Errorf("%s into %s: refused, yet handed rider %q crew %q", c.who, c.id, rider.ID, canonical)
			}
			continue
		}
		if want := store.UUIDString(h.users.ByToken[c.who].ID); rider.ID != want || rider.Role != c.role || canonical != h.crew {
			t.Errorf("%s into %s: rider %q role %q crew %q, want %q %q %q",
				c.who, c.id, rider.ID, rider.Role, canonical, want, c.role, h.crew)
		}
	}
}

// fakeSessions records what the hub was asked, as "call crew rider role what",
// and refuses with code when it is set.
type fakeSessions struct {
	asked []string
	code  string
}

func (f *fakeSessions) ask(call, crew string, rider protocol.Rider, what string) {
	f.asked = append(f.asked, strings.Join([]string{call, crew, rider.Name, rider.Role, what}, " "))
}

func (f *fakeSessions) CrewSessions(string) []protocol.LiveSession { return nil }

func (f *fakeSessions) OpenCrewSession(crew string, rider protocol.Rider, pick protocol.Control) (id, code, message string) {
	f.ask("open", crew, rider, pick.WorkoutName)
	return "s1", f.code, "Refused."
}

func (f *fakeSessions) OpenRideTogether(crew string, rider protocol.Rider) string {
	f.ask("together", crew, rider, "")
	return "s1"
}

func (f *fakeSessions) OpenCrewGame(crew string, rider protocol.Rider, cmd protocol.Control) (id, code, message string) {
	f.ask("game", crew, rider, cmd.Action)
	return "s1", f.code, "Refused."
}

func (f *fakeSessions) EndCrewSession(crew, id string, rider protocol.Rider) (code, message string) {
	f.ask("end", crew, rider, id)
	return f.code, "Refused."
}

func TestOpeningACrewSession(t *testing.T) {
	h := setup(t)
	path := "/api/crews/" + h.crew + "/sessions"
	if status, _ := h.call(t, "bob", http.MethodPost, path, `{"together":true}`); status != http.StatusNotFound {
		t.Errorf("with no hub wired: %d, want 404", status)
	}

	for _, c := range []struct {
		name, who, body, refusal string
		status                   int
		asked, code              string
	}{
		{"a workout", "bob", `{"workoutName":"Tempo"}`, "", 201, "open {crew} bob member Tempo", ""},
		{"no workout", "dave", `{"together":true}`, "", 201, "together {crew} dave admin ", ""},
		{"a game", "alice", `{"action":"game"}`, "", 201, "game {crew} alice owner game", ""},
		{"banned", "erin", `{"together":true}`, "", 404, "", "not_found"},
		{"outside the crew", "carol", `{"together":true}`, "", 404, "", "not_found"},
		{"signed out", "", `{"together":true}`, "", 401, "", "unauthorized"},
		{"an unknown field", "bob", `{"nonsense":true}`, "", 400, "", "invalid_request"},
		{"a bad workout", "bob", `{"workoutName":"x"}`, "validation_error", 400, "open {crew} bob member x", "validation_error"},
		{"a road not theirs", "bob", `{"workoutName":"x"}`, "forbidden", 403, "open {crew} bob member x", "forbidden"},
		{"a road to ask about", "bob", `{"workoutName":"x"}`, "consent_forbidden", 403, "open {crew} bob member x", "consent_forbidden"},
		{"a road that is gone", "bob", `{"workoutName":"x"}`, "not_found", 404, "open {crew} bob member x", "not_found"},
		{"a conflict", "bob", `{"action":"game"}`, "conflict", 409, "game {crew} bob member game", "conflict"},
	} {
		t.Run(c.name, func(t *testing.T) {
			hub := &fakeSessions{code: c.refusal}
			h.svc.SetCrewSessions(hub)
			status, body := h.call(t, c.who, http.MethodPost, path, c.body)
			if status != c.status {
				t.Errorf("status %d %v, want %d", status, body, c.status)
			}
			if got, want := strings.Join(hub.asked, "|"), strings.ReplaceAll(c.asked, "{crew}", h.crew); got != want {
				t.Errorf("the hub was asked %q, want %q", got, want)
			}
			want := map[string]any{"id": "s1"}
			if c.code != "" {
				want = map[string]any{"error": c.code, "message": body["message"]}
			}
			if got, want := jsonOf(t, body), jsonOf(t, want); got != want || body["message"] == "" {
				t.Errorf("answered %s, want %s", got, want)
			}
		})
	}
}

func TestEndingACrewSession(t *testing.T) {
	h := setup(t)
	path := "/api/crews/" + h.crew + "/sessions/s1/end"
	if status, _ := h.call(t, "alice", http.MethodPost, path, ""); status != http.StatusNotFound {
		t.Errorf("with no hub wired: %d, want 404", status)
	}

	for _, c := range []struct {
		name, who, refusal string
		status             int
		asked, code        string
	}{
		{"the owner", "alice", "", 204, "end {crew} alice owner s1", ""},
		// Who may end one is the hub's to say; it needs the role to say it.
		{"a member", "bob", "forbidden", 403, "end {crew} bob member s1", "forbidden"},
		{"already over", "dave", "not_found", 404, "end {crew} dave admin s1", "not_found"},
		{"anything else", "dave", "validation_error", 409, "end {crew} dave admin s1", "conflict"},
		{"banned", "erin", "", 404, "", "not_found"},
		{"outside the crew", "carol", "", 404, "", "not_found"},
		{"signed out", "", "", 401, "", "unauthorized"},
	} {
		t.Run(c.name, func(t *testing.T) {
			hub := &fakeSessions{code: c.refusal}
			h.svc.SetCrewSessions(hub)
			status, body := h.call(t, c.who, http.MethodPost, path, "")
			if code, _ := body["error"].(string); status != c.status || code != c.code {
				t.Errorf("answered %d %q, want %d %q", status, code, c.status, c.code)
			}
			if got, want := strings.Join(hub.asked, "|"), strings.ReplaceAll(c.asked, "{crew}", h.crew); got != want {
				t.Errorf("the hub was asked %q, want %q", got, want)
			}
		})
	}
}

func jsonOf(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
