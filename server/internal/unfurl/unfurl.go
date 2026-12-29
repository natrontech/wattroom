// Package unfurl turns a link somebody pasted into a preview card (#866,
// ADR-0031). The browser cannot do it — almost nothing sends CORS headers to
// a page that is not its own — so the server fetches, and fetching a URL a
// stranger typed is an SSRF primitive. guard.go is the policy that makes it a
// bounded one; this file is the endpoint, the cache and the rider's ration.
//
// Nothing here is authoritative. A refused fetch, a timeout, a page with no
// metadata: all of them mean "no card", never an error the rider has to read.
// A dead preview costs nothing — the link still works.
package unfurl

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"sync"
	"time"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// UserSource is the sign-in gate — the same shape rooms and dms consume.
// Previews are for members of the app (ADR-0009), not for the internet.
type UserSource interface {
	RequireUser(w http.ResponseWriter, r *http.Request, signInMessage string) (db.User, bool)
}

const (
	// cacheTTL: a rider who scrolls past the same link twice costs the site
	// one request, not two. Long enough that re-reading one conversation
	// about one article is free; short enough that a fixed title fixes
	// itself.
	cacheTTL = 30 * time.Minute
	// A miss costs a third party one request, so the ration is per rider —
	// but it has to be a bucket rather than a spacing. Opening a busy channel
	// asks for every distinct link on the screen at once, and a fixed gap
	// between asks would refuse most of them for no reason anybody could see.
	// Burst covers a screenful; the refill is what bounds a rider who keeps
	// pasting.
	riderBurst  = 15
	riderRefill = 3 // tokens per second
	// maxCacheKeys bounds entries, not links (#1739). Keyed on (rider, url),
	// one article held for twenty riders is twenty of these — so per-rider
	// keying costs hit rate, never the ceiling. An entry is one Card, whose
	// text parse.go truncates and whose URLs cannot outrun the read cap, so
	// the ceiling holds whatever the mix of riders and links behind it.
	maxCacheKeys = 2048
	maxRiderKeys = 4096
)

// cacheKey is why a hit tells a rider nothing about anybody else (#1739).
// The cache was keyed on the URL alone and consulted before the ration, so
// any signed-in rider could time GET /api/unfurl?url=X and learn for free
// whether somebody else on the instance had pasted X inside the TTL —
// negatives included, since a page that offers nothing is cached too. With
// the rider in the key, a hit can only be their own paste coming back.
//
// The price, chosen over spending a ration unit on hits: the same link is
// fetched once per rider who sees it rather than once per instance.
type cacheKey struct {
	rider string
	url   string
}

type entry struct {
	card Card
	// ok=false is cached too: a page that offers nothing must not be re-asked
	// every time somebody scrolls past the line that links it.
	ok  bool
	exp time.Time
}

type Service struct {
	users UserSource
	log   *slog.Logger
	// The guarded outbound client (guard.go). Held rather than reached for:
	// nothing in this package opens a socket any other way.
	out *Fetcher

	mu      sync.Mutex
	cache   map[cacheKey]entry
	buckets map[string]*bucket
	now     func() time.Time
	// The ration, as fields so a test can measure the cache and the ration
	// separately instead of one masking the other. burst 0 means no ration.
	burst  float64
	refill float64
}

func New(users UserSource, log *slog.Logger) *Service {
	return &Service{
		users:   users,
		log:     log,
		out:     NewFetcher(log),
		cache:   map[cacheKey]entry{},
		buckets: map[string]*bucket{},
		now:     time.Now,
		burst:   riderBurst,
		refill:  riderRefill,
	}
}

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/unfurl", s.handleUnfurl)
	mux.HandleFunc("GET /api/unfurl/image", s.handleImage)
}

// handleUnfurl answers with the card for one link, or 204 when there is
// nothing to draw. Never an error status for "that page had no metadata" —
// the client draws a card or it doesn't, and either is a normal outcome.
func (s *Service) handleUnfurl(w http.ResponseWriter, r *http.Request) {
	me, ok := s.users.RequireUser(w, r, "Sign in to see link previews.")
	if !ok {
		return
	}
	raw := r.URL.Query().Get("url")
	target, err := url.Parse(raw)
	if err != nil || s.out.checkTarget(target) != nil {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"That is not a link WattRoom can preview.", "url")
		return
	}
	// The fragment is the reader's business, not the page's — dropping it
	// keeps one cache entry per page instead of one per anchor.
	target.Fragment = ""
	rider := rationKey(me)
	key := cacheKey{rider: rider, url: target.String()}

	if cached, hit := s.cached(key); hit {
		s.respond(w, cached)
		return
	}
	if !s.allow(rider) {
		// 429 rate_limited, not 204. They mean different things to the client:
		// 204 is "we looked and there is nothing", which it remembers, and
		// this is "ask again in a moment", which it must not. errors.md gives
		// the ceiling its own code precisely so the two cannot be confused.
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited",
			"Too many previews at once — give it a moment.")
		return
	}
	card, found := s.fetch(r.Context(), key.url)
	// A page left or reloaded mid-fetch cancels it: that says nothing about the
	// link, and remembering it left the rider without a card for cacheTTL.
	if !found && r.Context().Err() != nil {
		return
	}
	s.remember(key, card, found)
	s.respond(w, entry{card: card, ok: found})
}

func (s *Service) respond(w http.ResponseWriter, e entry) {
	if !e.ok {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	// Per rider, not shared: the card is the same for everyone, but this
	// response rode their session and no cache in between should keep it.
	w.Header().Set("Cache-Control", "private, max-age=600")
	httpx.WriteJSON(w, http.StatusOK, e.card)
}

// fetch does the guarded GET and reads the head. Every failure is the same
// answer — no card — logged at debug because a link that does not unfurl is
// the ordinary case, not an incident.
func (s *Service) fetch(ctx context.Context, target string) (Card, bool) {
	ctx, cancel := context.WithTimeout(ctx, fetchTimeout)
	defer cancel()
	res, err := s.out.get(ctx, target)
	if err != nil {
		s.log.Debug("unfurl fetch", "err", err, "url", target)
		return Card{}, false
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return Card{}, false
	}
	if !isHTML(res.Header.Get("Content-Type")) {
		// A PDF or a zip has no Open Graph, and reading half a megabyte of it
		// to discover that would be the point of the cap.
		return Card{}, false
	}
	// res.Request.URL is where the redirect chain ended — the right base for
	// a relative og:image, and the right host to name on the card.
	card := parse(io.LimitReader(res.Body, maxHTMLBytes), res.Request.URL)
	if !card.Filled() {
		return Card{}, false
	}
	return card, true
}

// handleImage proxies a preview thumbnail through our own origin. A chat is
// a room full of other people's links, and an <img> straight at their hosts
// would hand every reader's address to each of them the moment the pane
// scrolls — the exposure media.ts already refuses for pasted GIFs.
//
// This is not a second SSRF surface: it dials through the same guard as the
// unfurl above, for the same signed-in riders, so it grants no reach the
// endpoint beside it does not already grant.
func (s *Service) handleImage(w http.ResponseWriter, r *http.Request) {
	me, ok := s.users.RequireUser(w, r, "Sign in to see link previews.")
	if !ok {
		return
	}
	target := r.URL.Query().Get("url")
	if u, err := url.Parse(target); err != nil || s.out.checkTarget(u) != nil {
		httpx.WriteError(w, http.StatusBadRequest, "validation_error", "That is not an image WattRoom can load.")
		return
	}
	if !s.allow(rationKey(me) + ":img") {
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited",
			"Too many previews at once — give it a moment.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), fetchTimeout)
	defer cancel()
	res, err := s.out.get(ctx, target)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That preview image could not be loaded.")
		return
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That preview image could not be loaded.")
		return
	}
	// The type comes from the bytes, never from the header (#2240). Image()
	// has always read it this way and the reason is the same one here: these
	// bytes leave WattRoom's own origin, and a host that declares image/png
	// and sends a document was otherwise believed — with nosniff and the CSP
	// left holding it, which is exactly the dependency ADR-0031 did not want.
	//
	// Only the sniffing window is buffered. http.DetectContentType reads 512
	// bytes and no more, so the rest of the picture still streams to a rider
	// who is waiting on it.
	head := make([]byte, 512)
	n, err := io.ReadFull(res.Body, head)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That preview image could not be loaded.")
		return
	}
	head = head[:n]
	kind := detectImage(head)
	if !renderableImage(kind) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That preview image could not be loaded.")
		return
	}
	w.Header().Set("Content-Type", kind)
	// Bytes from a stranger's host, served from our origin: a polyglot that
	// declares itself an image must never be re-read as HTML.
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	// Truncating at the cap is deliberate: a half-drawn thumbnail is a better
	// outcome than an unbounded copy from a host that never stops sending.
	rest := io.LimitReader(res.Body, maxImageBytes-int64(n))
	if _, err := io.Copy(w, io.MultiReader(bytes.NewReader(head), rest)); err != nil {
		s.log.Debug("unfurl image copy", "err", err)
	}
}

func isHTML(contentType string) bool {
	kind, _, err := mime.ParseMediaType(contentType)
	if err != nil {
		// No Content-Type at all: old servers do this and are usually HTML.
		// The byte cap and the tokenizer make being wrong cheap.
		return contentType == ""
	}
	return kind == "text/html" || kind == "application/xhtml+xml"
}

// rationKey is the rider's ration key. Their id, never their name.
func rationKey(u db.User) string { return store.UUIDString(u.ID) }

func (s *Service) cached(key cacheKey) (entry, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	e, ok := s.cache[key]
	if !ok || s.now().After(e.exp) {
		return entry{}, false
	}
	return e, true
}

func (s *Service) remember(key cacheKey, card Card, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	// A bound, not an eviction policy: the map is a cache, and dropping all
	// of it costs one round of refetching. An LRU here would be machinery
	// for a map that holds titles.
	if len(s.cache) >= maxCacheKeys {
		s.cache = map[cacheKey]entry{}
	}
	s.cache[key] = entry{card: card, ok: ok, exp: s.now().Add(cacheTTL)}
}

// bucket is one rider's allowance: tokens that refill with time.
type bucket struct {
	tokens float64
	last   time.Time
}

// allow spends one token, refilling first. A full bucket lets a rider open a
// channel and see every link on the screen at once; an empty one costs them
// the wait, not the preview — the client asks again.
//
// The map is dropped rather than swept when it grows. Every entry is a
// timestamp and a float, and a rider whose bucket is forgotten starts full,
// which is the same place time would have put them.
func (s *Service) allow(key string) bool {
	if s.burst <= 0 {
		return true
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	b, seen := s.buckets[key]
	if !seen {
		if len(s.buckets) >= maxRiderKeys {
			s.buckets = map[string]*bucket{}
		}
		b = &bucket{tokens: s.burst, last: now}
		s.buckets[key] = b
	}
	b.tokens = min(s.burst, b.tokens+now.Sub(b.last).Seconds()*s.refill)
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}
