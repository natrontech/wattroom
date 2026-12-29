package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/natrontech/wattroom/server/internal/budget"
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
	return codeCallFrom(t, s, "192.0.2.1", path, body)
}

func codeCallFrom(t *testing.T, s *Service, client, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost,
		"http://localhost:8080"+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = net.JoinHostPort(client, "4242")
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
	if len(typedCode(code)) != codeLength {
		t.Fatalf("no ten-letter code mailed to %s: %q", address, code)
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

func start(t *testing.T, s *Service, client, address string) *httptest.ResponseRecorder {
	t.Helper()
	return codeCallFrom(t, s, client, "/api/auth/email/start", `{"email":"`+address+`"}`)
}

func finish(t *testing.T, s *Service, client, address, code string) *httptest.ResponseRecorder {
	t.Helper()
	return codeCallFrom(t, s, client, "/api/auth/email/finish", finishBody(address, code, "X"))
}

// The rule the ceiling stands on: whoever used up an inbox's mails, the codes
// in it work, from any browser, and using one makes room for another.
func TestEmailCodeRefusedInboxStillHoldsWorkingCodes(t *testing.T) {
	s, m := codeService(t)
	address := fresh("full")
	var codes []string
	for range codesPerInbox {
		codes = append(codes, mailedCode(t, s, m, address))
	}
	w := start(t, s, "198.51.100.7", address)
	if w.Code != http.StatusTooManyRequests || errField(t, w) != "code" {
		t.Fatalf("past the inbox's ceiling: %d %s", w.Code, w.Body.String())
	}
	if w := finish(t, s, "198.51.100.7", address, codes[0]); w.Code != http.StatusOK {
		t.Fatalf("oldest code: %d %s", w.Code, w.Body.String())
	}
	if w := finish(t, s, "198.51.100.7", address, codes[0]); w.Code != http.StatusBadRequest {
		t.Fatalf("a spent code worked again: %d", w.Code)
	}
	if w := start(t, s, "198.51.100.7", address); w.Code != http.StatusNoContent {
		t.Fatalf("a used code left no room: %d %s", w.Code, w.Body.String())
	}
	typed := strings.ToLower(strings.ReplaceAll(codes[codesPerInbox-1], "-", " "))
	if w := finish(t, s, "192.0.2.1", address, typed); w.Code != http.StatusOK {
		t.Fatalf("newest code, typed by hand: %d %s", w.Code, w.Body.String())
	}
}

// However the mails are spaced, an inbox that gets no more for now holds a
// live code, and it is asked again once it has none.
func TestEmailCodeCeilingNeverOutlivesTheCodes(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		c, b := newCodeStore(), budget.NewKeeping[string](codesPerInbox, codeTTL)
		newest, refusals := "", 0
		for range 500 {
			if ok, _ := b.Take("a"); ok {
				newest, _ = c.put("a")
			} else if refusals++; !c.check("a", newest) {
				t.Fatal("no mail, and no live code either")
			}
			time.Sleep(4 * time.Minute)
		}
		if refusals == 0 {
			t.Fatal("the ceiling was never reached")
		}
		time.Sleep(codeTTL + time.Second)
		if c.check("a", newest) {
			t.Fatal("alive after its time")
		}
	})
}

// A network's wrong codes are bounded over all inboxes, right ones cost
// nothing, and another network is not held to it.
func TestEmailCodeWrongGuessesPerNetwork(t *testing.T) {
	s, m := codeService(t)
	address := fresh("guess")
	code := mailedCode(t, s, m, address)
	for i := range codeGuessesPerNetwork {
		// One /48, a new /64 each time.
		client := fmt.Sprintf("2001:db8:1:%x::1", i)
		if w := finish(t, s, client, fresh("any"), "AAAAAAAAAA"); w.Code != http.StatusBadRequest {
			t.Fatalf("wrong code %d: %d %s", i, w.Code, w.Body.String())
		}
	}
	if w := finish(t, s, "2001:db8:1:ffff::1", address, code); w.Code != http.StatusTooManyRequests {
		t.Fatalf("past the ceiling: %d %s", w.Code, w.Body.String())
	}
	if w := finish(t, s, "2001:db8:2::1", address, code); w.Code != http.StatusOK {
		t.Fatalf("another network: %d %s", w.Code, w.Body.String())
	}
}

func TestEmailCodeBurnsAfterItsTries(t *testing.T) {
	c := newCodeStore()
	code, _ := c.put("a")
	for range codeTries - 1 {
		c.check("a", "AAAAAAAAAA")
	}
	if !c.check("a", code) {
		t.Fatal("burned early")
	}
	c.check("a", "AAAAAAAAAA")
	if c.check("a", code) {
		t.Fatal("a burned code still works")
	}
}

// Codes are bounded per network over all inboxes, used or not.
func TestEmailCodeAsksPerNetwork(t *testing.T) {
	s, m := codeService(t)
	address := fresh("same")
	for i := range codeAsksPerNetwork {
		if i%2 == 0 {
			mailedCode(t, s, m, fresh("other"))
		} else if w := finish(t, s, fmt.Sprintf("198.51.100.%d", i), address, mailedCode(t, s, m, address)); w.Code != http.StatusOK {
			t.Fatalf("finish: %d %s", w.Code, w.Body.String())
		}
	}
	if w := start(t, s, "192.0.2.1", fresh("over")); w.Code != http.StatusTooManyRequests {
		t.Fatalf("past the network's ceiling: %d", w.Code)
	}
}

// A code opens the account of the address it was mailed to and no other, so
// an address that only lower-cases into another one is refused.
func TestEmailCodeRefusesLookalikeAddresses(t *testing.T) {
	s, m := codeService(t)
	for _, address := range []string{"rider@w\u0130ki.test", "ri\u212aer@wiki.test"} {
		if w := start(t, s, "192.0.2.1", address); w.Code != http.StatusBadRequest || errField(t, w) != "email" {
			t.Fatalf("%q: %d %s", address, w.Code, w.Body.String())
		}
	}
	if w := start(t, s, "192.0.2.1", "Rider@B\u00dcCHER.test"); w.Code != http.StatusNoContent {
		t.Fatalf("an umlaut address: %d %s", w.Code, w.Body.String())
	}
	if m.codes["rider@b\u00fccher.test"] == "" {
		t.Fatalf("mailed to another address than the code is kept under: %v", m.codes)
	}
}

// A phone that switches to the mail app drops the request; the mail still
// goes out, and its code works.
func TestEmailCodeOutlivesTheRequest(t *testing.T) {
	s, m := codeService(t)
	address := fresh("gone")
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "http://localhost:8080/api/auth/email/start",
		strings.NewReader(`{"email":"`+address+`"}`))
	req.Header.Set("Content-Type", "application/json")
	s.handleEmailCodeStart(httptest.NewRecorder(), req)
	if w := finish(t, s, "192.0.2.1", address, m.codes[address]); w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
}

// A mail that never left costs the inbox nothing.
func TestEmailCodeFailedSendIsRefunded(t *testing.T) {
	s, m := codeService(t)
	address := fresh("refund")
	m.codeErr = errors.New("transport down")
	for range codesPerInbox + 1 {
		if w := start(t, s, "192.0.2.1", address); w.Code != http.StatusBadGateway {
			t.Fatalf("failed send: %d %s", w.Code, w.Body.String())
		}
	}
	if n := len(s.codes.m[address]); n != 0 {
		t.Fatalf("%d codes live that no mail carries", n)
	}
	m.codeErr = nil
	for range codesPerInbox {
		mailedCode(t, s, m, address)
	}
}

// A mail that timed out may still arrive: its code works, and it is counted.
func TestEmailCodeTimedOutSendKeepsItsCode(t *testing.T) {
	s, m := codeService(t)
	address := fresh("slow")
	m.codeErr = fmt.Errorf("post: %w", context.DeadlineExceeded)
	for range codesPerInbox {
		if w := start(t, s, "192.0.2.1", address); w.Code != http.StatusBadGateway || errField(t, w) != "" {
			t.Fatalf("timed out: %d %s", w.Code, w.Body.String())
		}
	}
	if w := start(t, s, "192.0.2.1", address); w.Code != http.StatusTooManyRequests {
		t.Fatalf("timed-out mails were not counted: %d", w.Code)
	}
	if w := finish(t, s, "192.0.2.1", address, s.codes.m[address][0].code); w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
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
