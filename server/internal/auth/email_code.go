package auth

// Sign-in by emailed code: the door for a rider with no GitHub or Strava.
// Type an address, get six digits, type them in. The first code for an
// address makes the account, with that address already verified.
//
// This reverses ADR-0029's "email is never the login identifier" (WATTROOM.md
// now says so). What that rule guarded against does not happen here: nothing
// merges on a matching address, because the code proves the mailbox and a
// verified address belongs to one account at most; and nothing enumerates,
// because start answers the same for every address — every address gets a
// code.

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

const (
	// Long enough to switch to the phone and back, short enough that a code
	// left in an inbox is dead by the time anyone else reads it.
	codeTTL = 10 * time.Minute
	// Wrong guesses before a code is burned: five in a million, per code.
	codeTries = 5
	// codeMax bounds the map, like challengeMax: start is unauthenticated.
	codeMax = 4096
	// Codes mailed to one address per hour, however many callers ask.
	codeMailsPerHour = 5
	// Per client address per loginWindow. A whole office signs in from one
	// address on a LAN-party evening, so this sits at the login door's 30,
	// not recovery's 5.
	codeAsksPerWindow = 30
)

type codeEntry struct {
	code    string
	expires time.Time
	tries   int
}

// codeStore holds the codes in flight, keyed by lower-cased address. In
// memory for challengeStore's reasons: a code is live state, the server is a
// single instance, and a restart costs a rider one "send a new code".
type codeStore struct {
	mu sync.Mutex
	m  map[string]*codeEntry
}

func newCodeStore() *codeStore { return &codeStore{m: map[string]*codeEntry{}} }

// put mints a fresh code for key, replacing any still in flight. False when
// the store is full.
func (c *codeStore) put(key string) (string, bool) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", false
	}
	code := fmt.Sprintf("%06d", n.Int64())
	now := time.Now()

	c.mu.Lock()
	defer c.mu.Unlock()
	// ponytail: swept on write, as challengeStore is.
	for k, v := range c.m {
		if now.After(v.expires) {
			delete(c.m, k)
		}
	}
	if _, ok := c.m[key]; !ok && len(c.m) >= codeMax {
		return "", false
	}
	c.m[key] = &codeEntry{code: code, expires: now.Add(codeTTL)}
	return code, true
}

// check reports whether code is key's live code. A wrong guess counts
// against it, and the last allowed one burns it. A right one leaves it in
// place: a new account's name step sends the same code again, and drop is
// what spends it once the session exists.
func (c *codeStore) check(key, code string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.m[key]
	if !ok || time.Now().After(e.expires) {
		delete(c.m, key)
		return false
	}
	if subtle.ConstantTimeCompare([]byte(e.code), []byte(code)) == 1 {
		return true
	}
	if e.tries++; e.tries >= codeTries {
		delete(c.m, key)
	}
	return false
}

func (c *codeStore) drop(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.m, key)
}

// emailAddress decodes nothing; it trims and validates the address a body
// carried, answering the field error itself.
func emailAddress(w http.ResponseWriter, raw string) (string, bool) {
	address := strings.TrimSpace(raw)
	if len(address) > 254 || !validEmail(address) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"That does not look like an email address.", "email")
		return "", false
	}
	return address, true
}

// handleEmailCodeStart mails a code to the address, known or not.
func (s *Service) handleEmailCodeStart(w http.ResponseWriter, r *http.Request) {
	if !s.SameOrigin(r) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Cross-origin request refused.")
		return
	}
	var body struct {
		Email string `json:"email"`
	}
	if err := httpx.DecodeStrict(r, &body); err != nil {
		httpx.WriteFieldError(w, http.StatusBadRequest, "invalid_request", "Send an email address.", "email")
		return
	}
	address, ok := emailAddress(w, body.Email)
	if !ok {
		return
	}
	if s.mailer == nil {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"This server cannot send email. Sign in another way.", "email")
		return
	}
	if s.throttle(w, r, s.codeDoor, tooManySignIns) {
		return
	}
	key := strings.ToLower(address)
	if ok, full := s.codeMail.Take(key); full {
		s.log.Warn("sign-in code mail budget full")
		httpx.WriteError(w, http.StatusServiceUnavailable, "rate_limited",
			"Sign-in by email is busy right now. Try again in a few minutes.")
		return
	} else if !ok {
		httpx.WriteFieldError(w, http.StatusTooManyRequests, "rate_limited",
			"That is a lot of codes for one address. Use the newest one, or wait an hour.", "email")
		return
	}
	code, ok := s.codes.put(key)
	if !ok {
		s.codeMail.Refund(key)
		httpx.WriteError(w, http.StatusServiceUnavailable, "rate_limited",
			"Sign-in by email is busy right now. Try again in a few minutes.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	if err := s.mailer.SendSignInCode(ctx, address, code); err != nil {
		s.codes.drop(key)
		s.codeMail.Refund(key)
		s.log.Warn("sign-in code not sent", "err", err)
		httpx.WriteFieldError(w, http.StatusBadGateway, "internal_error",
			"The email could not be sent. Check the address and try again.", "email")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleEmailCodeFinish spends a code: the account behind the address, or a
// new one named by the rider, gets a session.
func (s *Service) handleEmailCodeFinish(w http.ResponseWriter, r *http.Request) {
	if !s.SameOrigin(r) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Cross-origin request refused.")
		return
	}
	var body struct {
		Email string `json:"email"`
		Code  string `json:"code"`
		Name  string `json:"name"`
	}
	if err := httpx.DecodeStrict(r, &body); err != nil {
		httpx.WriteFieldError(w, http.StatusBadRequest, "invalid_request", "Send the address and the code.", "code")
		return
	}
	address, ok := emailAddress(w, body.Email)
	if !ok {
		return
	}
	if s.throttle(w, r, s.loginBudget, tooManySignIns) {
		return
	}
	key := strings.ToLower(address)
	if !s.codes.check(key, strings.ReplaceAll(body.Code, " ", "")) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"That code is wrong or has expired. Check the newest email, or send a new code.", "code")
		return
	}

	ctx := r.Context()
	created := false
	user, err := s.store.Queries.UserByVerifiedEmail(ctx, address)
	switch {
	case err == nil:
	case errors.Is(err, pgx.ErrNoRows):
		// Asked only now, past the code: before it, "this address has no
		// account" would be an answer to anyone who typed it.
		name := strings.TrimSpace(body.Name)
		if n := utf8.RuneCountInString(name); n == 0 || n > 60 {
			httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
				"New here. What should your crew call you? 1-60 characters.", "name")
			return
		}
		user, created, err = s.createEmailAccount(ctx, name, address)
		if err != nil {
			httpx.Fail(w, s.log, "email account create failed", err, "Your account could not be made. Try the code again.")
			return
		}
	default:
		httpx.Fail(w, s.log, "email sign-in lookup failed", err, "Signing you in failed on our side. Try again.")
		return
	}

	s.codes.drop(key)
	if err := s.startSession(w, r, user.ID); err != nil {
		httpx.Fail(w, s.log, "session create failed", err, "Signing you in failed on our side. Send a new code and try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"created": created})
}

// createEmailAccount makes the account a first code signs into. A second
// finish racing it for the same address loses at the unique index and
// adopts the winner, the way upsert's identity race does.
func (s *Service) createEmailAccount(ctx context.Context, name, address string) (db.User, bool, error) {
	q := s.store.Queries
	user, err := q.CreateUser(ctx, db.CreateUserParams{DisplayName: name, FtpWatts: 200, WeightKg: 75})
	if err != nil {
		return db.User{}, false, err
	}
	verified, err := q.SetVerifiedEmail(ctx, db.SetVerifiedEmailParams{ID: user.ID, Email: address})
	if err == nil {
		return verified, true, nil
	}
	_ = q.DeleteUser(ctx, user.ID)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		winner, lookupErr := q.UserByVerifiedEmail(ctx, address)
		return winner, false, lookupErr
	}
	return db.User{}, false, err
}
