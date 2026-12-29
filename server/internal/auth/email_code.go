package auth

// Sign-in by emailed code: the door for a rider with no GitHub or Strava.
// Type an address, get ten letters, type them in. The first code for an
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
	"math/big"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/metrics"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

const (
	// Long enough for a slow mail and a switch to the phone. It is also the
	// window of codesPerInbox, and has to stay so: a code outlives the window
	// it was counted in, so an address that gets no more mail for now still
	// has a code that works.
	codeTTL = 30 * time.Minute
	// Ten letters of RFC 8628's alphabet (section 6.1): no vowels, so no
	// words, and no digits to mistake for letters. 20^10 is ten million
	// million codes, which is what lets the ceilings below be generous.
	codeAlphabet = "BCDFGHJKLMNPQRSTVWXZ"
	codeLength   = 10
	// Wrong guesses before a code is burned. A wrong guess for an inbox counts
	// against all its codes, whoever makes it, so this is set where using them
	// up takes hundreds of networks. It bounds guessing one inbox's code to
	// about one in a thousand a year.
	codeTries = 100_000
	// Codes mailed to one inbox per codeTTL, whoever asks. A code that signed
	// somebody in no longer counts.
	codesPerInbox = 5
	// Codes one network may ask for per codeTTL, for all inboxes together. A
	// whole office signs in from one address on a LAN-party evening.
	codeAsksPerNetwork = 100
	// Wrong codes one network may type per codeTTL, for all inboxes together.
	// Many riders can share one, on a mobile carrier for example.
	codeGuessesPerNetwork = 300
)

type codeEntry struct {
	code    string
	expires time.Time
	tries   int
}

// codeStore holds the codes in flight, by lower-cased address. Every one of
// them works until it expires, in any browser: asking again takes nothing away
// from the codes already mailed. In memory for challengeStore's reasons: a
// code is live state, the server is a single instance, and a restart costs a
// rider one "send a new code". codeInbox bounds it: no code without a mail.
type codeStore struct {
	mu sync.Mutex
	m  map[string][]codeEntry
}

func newCodeStore() *codeStore { return &codeStore{m: map[string][]codeEntry{}} }

// put mints a code for inbox, beside any still in flight.
func (c *codeStore) put(inbox string) (string, error) {
	letters := make([]byte, codeLength)
	for i := range letters {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(codeAlphabet))))
		if err != nil {
			return "", err
		}
		letters[i] = codeAlphabet[n.Int64()]
	}
	code := string(letters)

	c.mu.Lock()
	defer c.mu.Unlock()
	// ponytail: swept on write, as challengeStore is.
	for k := range c.m {
		c.sweep(k)
	}
	c.m[inbox] = append(c.m[inbox], codeEntry{code: code, expires: time.Now().Add(codeTTL)})
	return code, nil
}

// check reports whether code is one of inbox's live codes. A wrong guess
// counts against all of them. A right one leaves its code in place: a new
// account's name step sends the same code again, and drop is what spends it
// once the account is known.
func (c *codeStore) check(inbox, code string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sweep(inbox)
	codes := c.m[inbox]
	right := 0
	for _, e := range codes {
		right |= subtle.ConstantTimeCompare([]byte(e.code), []byte(code))
	}
	if right == 1 {
		return true
	}
	for i := range codes {
		codes[i].tries++
	}
	return false
}

// drop spends one code and reports whether it was still there: of two requests
// racing with the same code, only one gets it.
func (c *codeStore) drop(inbox, code string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	before := len(c.m[inbox])
	c.keep(inbox, func(e codeEntry) bool { return e.code != code })
	return len(c.m[inbox]) < before
}

// sweep forgets inbox's expired and burned codes. The caller holds mu.
func (c *codeStore) sweep(inbox string) {
	now := time.Now()
	c.keep(inbox, func(e codeEntry) bool { return !now.After(e.expires) && e.tries < codeTries })
}

func (c *codeStore) keep(inbox string, live func(codeEntry) bool) {
	left := slices.DeleteFunc(c.m[inbox], func(e codeEntry) bool { return !live(e) })
	if len(left) == 0 {
		delete(c.m, inbox)
		return
	}
	c.m[inbox] = left
}

// typedCode is a code as the store keeps it, however it was typed or pasted.
func typedCode(raw string) string {
	return strings.ToUpper(strings.NewReplacer(" ", "", "-", "").Replace(raw))
}

// codeNetwork is who asks, for the ceilings here: httpx.ClientIP, with an IPv6
// address cut on to its /48, the most one site is commonly handed.
func codeNetwork(r *http.Request) string {
	client := httpx.ClientIP(r)
	prefix, err := netip.ParsePrefix(client)
	if err != nil {
		return client
	}
	return netip.PrefixFrom(prefix.Addr(), 48).Masked().String()
}

// codeEvents counts what happens to codes, by outcome alone: never an address
// or a network.
var codeEvents = promauto.With(metrics.Registry).NewCounterVec(prometheus.CounterOpts{
	Name: "wattroom_signin_codes_total",
	Help: "Sign-in codes by outcome (sent | send_failed | used | wrong | refused_network | refused_inbox | refused_guesses | full).",
}, []string{"outcome"})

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
	if !s.codeDoor.Spend(codeNetwork(r)) {
		codeEvents.WithLabelValues("refused_network").Inc()
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited",
			"Too many codes were asked for from this network. Wait half an hour, or sign in another way.")
		return
	}
	inbox := strings.ToLower(address)
	if ok, full := s.codeInbox.Take(inbox); full {
		codeEvents.WithLabelValues("full").Inc()
		s.log.Warn("sign-in code mail budget full")
		httpx.WriteError(w, http.StatusServiceUnavailable, "rate_limited",
			"Sign-in by email is busy right now. Try again in a few minutes.")
		return
	} else if !ok {
		// "code", not "email": the form goes on to the code, which is there.
		codeEvents.WithLabelValues("refused_inbox").Inc()
		httpx.WriteFieldError(w, http.StatusTooManyRequests, "rate_limited",
			"This address got several codes in the last half hour, and the newest one still works. Look in your spam folder too.", "code")
		return
	}
	code, err := s.codes.put(inbox)
	if err != nil {
		s.codeInbox.Refund(inbox)
		httpx.Fail(w, s.log, "sign-in code not made", err, "Your code could not be made. Try again.")
		return
	}
	// Not the request's own cancel: a phone that switches to the mail app
	// drops the request, and the mail is out by then.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 20*time.Second)
	defer cancel()
	// To the inbox the code is kept under, never the address as typed: a code
	// opens the account of the address it was mailed to and no other.
	if err := s.mailer.SendSignInCode(ctx, inbox, code[:codeLength/2]+"-"+code[codeLength/2:]); err != nil {
		codeEvents.WithLabelValues("send_failed").Inc()
		s.log.Warn("sign-in code not sent", "err", err)
		if errors.Is(err, context.DeadlineExceeded) {
			// It may still arrive, so its code stays and so does its charge.
			httpx.WriteError(w, http.StatusBadGateway, "internal_error",
				"The email is taking long. Look for it in a minute, or send a new code.")
			return
		}
		s.codes.drop(inbox, code)
		s.codeInbox.Refund(inbox)
		httpx.WriteFieldError(w, http.StatusBadGateway, "internal_error",
			"The email could not be sent. Check the address and try again.", "email")
		return
	}
	codeEvents.WithLabelValues("sent").Inc()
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
	// Charged before the look and given back for a right code, so guesses sent
	// side by side cannot slip past the ceiling.
	network := codeNetwork(r)
	if !s.codeGuesses.Spend(network) {
		codeEvents.WithLabelValues("refused_guesses").Inc()
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited",
			"Too many wrong codes from this network. Wait half an hour, or sign in another way.")
		return
	}
	inbox, code := strings.ToLower(address), typedCode(body.Code)
	if !s.codes.check(inbox, code) {
		codeEvents.WithLabelValues("wrong").Inc()
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"That code is wrong or has expired. Check the newest email, or send a new code.", "code")
		return
	}
	s.codeGuesses.Refund(network)

	ctx := r.Context()
	created := false
	user, err := s.store.Queries.UserByVerifiedEmail(ctx, inbox)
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
		user, created, err = s.createEmailAccount(ctx, name, inbox)
		if err != nil {
			httpx.Fail(w, s.log, "email account create failed", err, "Your account could not be made. Try the code again.")
			return
		}
	default:
		httpx.Fail(w, s.log, "email sign-in lookup failed", err, "Signing you in failed on our side. Try again.")
		return
	}

	if !s.codes.drop(inbox, code) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"That code was just used. Send a new code.", "code")
		return
	}
	// A code that was used makes room for the next one.
	s.codeInbox.Refund(inbox)
	codeEvents.WithLabelValues("used").Inc()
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
