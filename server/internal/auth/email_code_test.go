package auth

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// fresh is an address no earlier run of the suite has signed in with: the
// test database outlives a run.
func fresh(name string) string {
	return fmt.Sprintf("%s-%d@example.test", name, time.Now().UnixNano())
}

func codeService(t *testing.T) (*Service, *fakeMailer) {
	t.Helper()
	s := testService(t)
	m := &fakeMailer{}
	s.SetMailer(m)
	return s, m
}

func codeCall(t *testing.T, s *Service, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost,
		"http://localhost:8080"+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	if strings.HasSuffix(path, "/start") {
		s.handleEmailCodeStart(w, req)
	} else {
		s.handleEmailCodeFinish(w, req)
	}
	return w
}

func mailedCode(t *testing.T, s *Service, m *fakeMailer, address string) string {
	t.Helper()
	if w := codeCall(t, s, "/api/auth/email/start", `{"email":"`+address+`"}`); w.Code != http.StatusNoContent {
		t.Fatalf("start: %d %s", w.Code, w.Body.String())
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	code := m.codes[address]
	if len(code) != 6 {
		t.Fatalf("no six-digit code mailed to %s: %q", address, code)
	}
	return code
}

func finishBody(address, code, name string) string {
	b, _ := json.Marshal(map[string]string{"email": address, "code": code, "name": name})
	return string(b)
}

func errField(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	var e struct{ Field string }
	_ = json.Unmarshal(w.Body.Bytes(), &e)
	return e.Field
}

// A first code makes the account: the name is asked only past the code, the
// address arrives verified, and the code works once.
func TestEmailCodeMakesANewAccount(t *testing.T) {
	s, m := codeService(t)
	address := fresh("guest")
	code := mailedCode(t, s, m, address)

	w := codeCall(t, s, "/api/auth/email/finish", finishBody(address, code, ""))
	if w.Code != http.StatusBadRequest || errField(t, w) != "name" {
		t.Fatalf("no name: want a name field error, got %d %s", w.Code, w.Body.String())
	}
	w = codeCall(t, s, "/api/auth/email/finish", finishBody(strings.ToUpper(address[:1])+address[1:], code, " Lan Guest "))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"created":true`) {
		t.Fatalf("with a name: %d %s", w.Code, w.Body.String())
	}
	if len(w.Result().Cookies()) == 0 {
		t.Fatal("no session cookie")
	}
	user, err := s.store.Queries.UserByVerifiedEmail(t.Context(), address)
	if err != nil {
		t.Fatalf("no account holds the address verified: %v", err)
	}
	if user.DisplayName != "Lan Guest" {
		t.Fatalf("name %q", user.DisplayName)
	}

	w = codeCall(t, s, "/api/auth/email/finish", finishBody(address, code, "Again"))
	if w.Code != http.StatusBadRequest || errField(t, w) != "code" {
		t.Fatalf("a spent code worked again: %d %s", w.Code, w.Body.String())
	}

	// The next evening: the same address signs into the same account.
	code = mailedCode(t, s, m, address)
	w = codeCall(t, s, "/api/auth/email/finish", finishBody(address, code, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"created":false`) {
		t.Fatalf("second sign-in: %d %s", w.Code, w.Body.String())
	}
	again, _ := s.store.Queries.UserByVerifiedEmail(t.Context(), address)
	if again.ID != user.ID {
		t.Fatal("second sign-in reached another account")
	}
}

// Five wrong guesses burn the code, so the right one no longer works.
func TestEmailCodeBurnsAfterWrongGuesses(t *testing.T) {
	s, m := codeService(t)
	address := fresh("guess")
	code := mailedCode(t, s, m, address)
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	for range codeTries {
		if w := codeCall(t, s, "/api/auth/email/finish", finishBody(address, wrong, "X")); w.Code != http.StatusBadRequest {
			t.Fatalf("wrong code accepted: %d", w.Code)
		}
	}
	if w := codeCall(t, s, "/api/auth/email/finish", finishBody(address, code, "X")); w.Code != http.StatusBadRequest {
		t.Fatalf("burned code still works: %d %s", w.Code, w.Body.String())
	}
}

// A new code replaces the old one.
func TestEmailCodeNewestWins(t *testing.T) {
	s, m := codeService(t)
	address := fresh("twice")
	first := mailedCode(t, s, m, address)
	second := mailedCode(t, s, m, address)
	if first != second {
		if w := codeCall(t, s, "/api/auth/email/finish", finishBody(address, first, "X")); w.Code != http.StatusBadRequest {
			t.Fatalf("old code still works: %d", w.Code)
		}
	}
	if w := codeCall(t, s, "/api/auth/email/finish", finishBody(address, second, "X")); w.Code != http.StatusOK {
		t.Fatalf("newest code refused: %d %s", w.Code, w.Body.String())
	}
}

func TestEmailCodeStartRefusesBadInput(t *testing.T) {
	s, _ := codeService(t)
	for _, body := range []string{`{"email":"not an address"}`, `{}`, `{"email":"a@b.test","x":1}`} {
		if w := codeCall(t, s, "/api/auth/email/start", body); w.Code != http.StatusBadRequest {
			t.Fatalf("%s: %d", body, w.Code)
		}
	}
}
