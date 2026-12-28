// Package push tells a rider what happened while WattRoom was closed: Web
// Push (RFC 8030) to the browsers that asked, encrypted (RFC 8291) and
// signed (RFC 8292) with the stdlib. Three kinds, each its own opt-in switch
// in Settings: a direct message, a planned session about to start, and a
// call starting in a crew's voice channel.
//
// A push says who, what and where to go: never a ride's numbers, a route or
// a place, or anything from Strava, and never the words of a message. A
// rider with WattRoom in view on any screen gets none (WATTROOM.md
// "Notifications fire when nobody is looking").
//
// Without both VAPID keys the constructor returns nil and nothing here
// exists: no endpoint, and /api/me carries no key, so Settings shows no
// switch.
package push

import (
	"context"
	"crypto/ecdh"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/budget"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/safego"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// The env vars the operator sets, as `npx web-push generate-vapid-keys`
// prints them. Either one missing turns Web Push off.
const (
	envPublic  = "WATTROOM_VAPID_PUBLIC_KEY"
	envPrivate = "WATTROOM_VAPID_PRIVATE_KEY"
)

// The kinds a browser may opt into, one Settings switch each.
const (
	KindDM      = "dm"
	KindSession = "session"
	KindCall    = "call"
)

var kinds = []string{KindDM, KindSession, KindCall}

// How many browsers one rider keeps subscribed; the oldest beyond it go.
const keepPerRider = 10

// One call notification per rider per voice channel in this window: a
// call that empties and fills again is the same evening, not news.
const callWindow = 30 * time.Minute

// UserSource is the auth service, as far as push needs it.
type UserSource interface {
	RequireUser(w http.ResponseWriter, r *http.Request, signInMessage string) (db.User, bool)
}

type Service struct {
	store *store.Store
	users UserSource
	log   *slog.Logger
	vapid *vapid
	httpc *http.Client
	now   func() time.Time
	// Whether the server may post to an endpoint: a known push service.
	endpointOK func(string) bool
	// Whether any of the rider's screens has WattRoom in view (the hub).
	looking func(userID string) bool
	calls   *budget.Budget[string]
}

// New is the service, or nil without both VAPID keys. baseURL is the
// contact RFC 8292 asks a sender to name.
func New(st *store.Store, users UserSource, log *slog.Logger, baseURL string) *Service {
	public, private := os.Getenv(envPublic), os.Getenv(envPrivate)
	if public == "" || private == "" {
		return nil
	}
	v, err := parseVAPID(public, private, baseURL)
	if err != nil {
		log.Error("web push is off: the VAPID keys are unusable", "err", err)
		return nil
	}
	return newService(st, users, log, v)
}

func newService(st *store.Store, users UserSource, log *slog.Logger, v *vapid) *Service {
	return &Service{
		store: st, users: users, log: log, vapid: v, now: time.Now,
		httpc: &http.Client{
			Timeout: 10 * time.Second,
			// A push service answers; it never sends the server elsewhere.
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		endpointOK: allowedEndpoint,
		looking:    func(string) bool { return false },
		calls:      budget.New[string](1, callWindow),
	}
}

// PublicKey is what a browser subscribes with (applicationServerKey).
func (s *Service) PublicKey() string { return s.vapid.public }

// SetLooking wires in the hub's view of who has WattRoom open and in view.
func (s *Service) SetLooking(looking func(userID string) bool) { s.looking = looking }

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("PUT /api/push/subscription", s.handleSubscribe)
	mux.HandleFunc("DELETE /api/push/subscription", s.handleUnsubscribe)
}

// handleSubscribe stores this browser's subscription and the kinds it wants.
// No kinds is the last switch turned off: the row goes.
func (s *Service) handleSubscribe(w http.ResponseWriter, r *http.Request) {
	me, ok := s.users.RequireUser(w, r, "Sign in to get notifications.")
	if !ok {
		return
	}
	var req struct {
		Endpoint string `json:"endpoint"`
		Keys     struct {
			P256dh string `json:"p256dh"`
			Auth   string `json:"auth"`
		} `json:"keys"`
		Kinds []string `json:"kinds"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	if !s.endpointOK(req.Endpoint) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"This browser's push service is not one WattRoom sends to.", "endpoint")
		return
	}
	p256dh, err := unb64(req.Keys.P256dh)
	if err == nil {
		_, err = ecdh.P256().NewPublicKey(p256dh)
	}
	auth, authErr := unb64(req.Keys.Auth)
	if err != nil || authErr != nil || len(auth) != 16 {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"This browser sent keys WattRoom cannot encrypt for.", "keys")
		return
	}
	wanted := make([]string, 0, len(kinds))
	for _, kind := range req.Kinds {
		if !slices.Contains(kinds, kind) {
			httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", "That is not a kind of notification.", "kinds")
			return
		}
		if !slices.Contains(wanted, kind) {
			wanted = append(wanted, kind)
		}
	}
	if len(wanted) == 0 {
		s.unsubscribe(w, r, me.ID, req.Endpoint)
		return
	}
	if _, err := s.store.Queries.UpsertPushSubscription(r.Context(), db.UpsertPushSubscriptionParams{
		UserID: me.ID, Endpoint: req.Endpoint, P256dh: p256dh, Auth: auth, Kinds: wanted,
	}); err != nil {
		httpx.Fail(w, s.log, "push subscribe failed", err, "Notifications could not be switched on. Try again.")
		return
	}
	if err := s.store.Queries.PrunePushSubscriptions(r.Context(), db.PrunePushSubscriptionsParams{
		UserID: me.ID, Keep: keepPerRider,
	}); err != nil {
		s.log.Warn("prune push subscriptions", "err", err)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"kinds": wanted})
}

func (s *Service) handleUnsubscribe(w http.ResponseWriter, r *http.Request) {
	me, ok := s.users.RequireUser(w, r, "Sign in to change notifications.")
	if !ok {
		return
	}
	var req struct {
		Endpoint string `json:"endpoint"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	s.unsubscribe(w, r, me.ID, req.Endpoint)
}

func (s *Service) unsubscribe(w http.ResponseWriter, r *http.Request, me pgtype.UUID, endpoint string) {
	if err := s.store.Queries.DeletePushSubscription(r.Context(), db.DeletePushSubscriptionParams{
		UserID: me, Endpoint: endpoint,
	}); err != nil {
		httpx.Fail(w, s.log, "push unsubscribe failed", err, "Notifications could not be switched off. Try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"kinds": []string{}})
}

// message is what the service worker shows: who and what as the title and
// body, where a tap goes, and a tag that folds repeats into one.
type message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
	Tag   string `json:"tag"`
}

// target is one browser to push to, and whose it is.
type target struct {
	user     pgtype.UUID
	endpoint string
	p256dh   []byte
	auth     []byte
}

// send pushes msg to each target whose rider has nothing of WattRoom in
// view, and forgets a browser its push service says is gone.
func (s *Service) send(ctx context.Context, targets []target, msg message, ttl time.Duration) {
	body, err := json.Marshal(msg)
	if err != nil {
		s.log.Error("push message", "err", err)
		return
	}
	looking := map[pgtype.UUID]bool{}
	for _, t := range targets {
		seen, ok := looking[t.user]
		if !ok {
			seen = s.looking(store.UUIDString(t.user))
			looking[t.user] = seen
		}
		if seen {
			continue
		}
		err := s.deliver(ctx, t, body, ttl, "high")
		if errors.Is(err, errGone) {
			if err := s.store.Queries.DeletePushEndpoint(ctx, t.endpoint); err != nil {
				s.log.Warn("push: forget a gone subscription", "err", err)
			}
			continue
		}
		if err != nil {
			s.log.Warn("push not delivered", "err", err, "tag", msg.Tag)
		}
	}
}

// background runs fn off the request with its own deadline: a handler never
// waits on a push service.
func (s *Service) background(where string, fn func(ctx context.Context)) {
	safego.Go(s.log, where, func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		fn(ctx)
	})
}

// DirectMessage tells a rider a friend wrote to them, or poked them. The
// words stay in the thread: a notification is no place for them.
func (s *Service) DirectMessage(to, from pgtype.UUID, fromName string, poke bool) {
	s.background("push dm", func(ctx context.Context) { s.directMessage(ctx, to, from, fromName, poke) })
}

func (s *Service) directMessage(ctx context.Context, to, from pgtype.UUID, fromName string, poke bool) {
	rows, err := s.store.Queries.ListPushSubscriptions(ctx, db.ListPushSubscriptionsParams{UserID: to, Kind: KindDM})
	if err != nil {
		s.log.Warn("push dm audience", "err", err)
		return
	}
	targets := make([]target, 0, len(rows))
	for _, row := range rows {
		targets = append(targets, target{user: to, endpoint: row.Endpoint, p256dh: row.P256dh, auth: row.Auth})
	}
	s.send(ctx, targets, dmMessage(store.UUIDString(from), fromName, poke), 24*time.Hour)
}

func dmMessage(fromID, fromName string, poke bool) message {
	body := "sent you a message"
	if poke {
		body = "poked you"
	}
	// The in-app notification's own tag and link (dm/heads.svelte.ts), so a
	// window that also announced it shows one notification, not two.
	return message{Title: fromName, Body: body, URL: "/messages/dm/" + fromID, Tag: "dm-" + fromID}
}

// CallStarted tells the riders who may enter a voice channel that someone
// opened a call in it. The hub calls it when the channel's first voice
// connection arrives.
func (s *Service) CallStarted(channel, rider, name string) {
	s.background("push call", func(ctx context.Context) { s.callStarted(ctx, channel, rider, name) })
}

func (s *Service) callStarted(ctx context.Context, channel, rider, name string) {
	channelID, err := store.ParseUUID(channel)
	riderID, riderErr := store.ParseUUID(rider)
	if err != nil || riderErr != nil {
		return
	}
	place, err := s.store.Queries.GetPushChannel(ctx, channelID)
	if err != nil {
		return // not a crew's voice channel
	}
	rows, err := s.store.Queries.ListPushChannelAudience(ctx, db.ListPushChannelAudienceParams{
		ChannelID: channelID, Actor: riderID,
	})
	if err != nil {
		s.log.Warn("push call audience", "err", err)
		return
	}
	targets := make([]target, 0, len(rows))
	// One decision per rider, for every browser of theirs. A rider who is
	// looking gets no push, so the call does not spend their window.
	ring := map[pgtype.UUID]bool{}
	for _, row := range rows {
		rings, decided := ring[row.UserID]
		if !decided {
			rider := store.UUIDString(row.UserID)
			rings = !s.looking(rider) && s.calls.Spend(rider+"/"+channel)
			ring[row.UserID] = rings
		}
		if !rings {
			continue
		}
		targets = append(targets, target{user: row.UserID, endpoint: row.Endpoint, p256dh: row.P256dh, auth: row.Auth})
	}
	msg := message{
		Title: place.CrewName,
		Body:  name + " started a call in " + place.Name,
		URL:   "/crew/" + store.UUIDString(place.CrewID) + "/v/" + channel,
		Tag:   "call-" + channel,
	}
	// A call is news while it runs: an hour-old one is not worth showing.
	s.send(ctx, targets, msg, 10*time.Minute)
}

// sessionTick is how often the loop looks for sessions about to start.
const sessionTick = time.Minute

// SessionLoop pushes "starts in 10 minutes" to whoever planned a session
// or said they are going, until ctx is done.
func (s *Service) SessionLoop(ctx context.Context) {
	ticker := time.NewTicker(sessionTick)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.sessionsDue(ctx)
		}
	}
}

func (s *Service) sessionsDue(ctx context.Context) {
	due, err := s.store.Queries.ClaimSessionsToPush(ctx)
	if err != nil {
		s.log.Warn("push: claim sessions", "err", err)
		return
	}
	for _, session := range due {
		rows, err := s.store.Queries.ListPushSessionAudience(ctx, db.ListPushSessionAudienceParams{
			CrewID: session.CrewID, ChannelID: session.ChannelID,
			CreatedBy: session.CreatedBy, SessionID: session.ID,
		})
		if err != nil {
			s.log.Warn("push session audience", "err", err)
			continue
		}
		if len(rows) == 0 {
			continue
		}
		crew, err := s.store.Queries.GetCrewName(ctx, session.CrewID)
		if err != nil {
			continue
		}
		targets := make([]target, 0, len(rows))
		for _, row := range rows {
			targets = append(targets, target{user: row.UserID, endpoint: row.Endpoint, p256dh: row.P256dh, auth: row.Auth})
		}
		s.send(ctx, targets, sessionMessage(session, crew, s.now()), 10*time.Minute)
	}
}

// sessionMessage names the crew and how soon; never the workout, whose name
// may be a route's.
func sessionMessage(session db.ClaimSessionsToPushRow, crew string, now time.Time) message {
	crewID := store.UUIDString(session.CrewID)
	url := "/crew/" + crewID + "/schedule"
	if session.ChannelID.Valid {
		url = "/crew/" + crewID + "/v/" + store.UUIDString(session.ChannelID)
	}
	minutes := int(session.StartsAt.Time.Sub(now).Round(time.Minute) / time.Minute)
	body := "Your session starts now"
	switch {
	case minutes == 1:
		body = "Your session starts in a minute"
	case minutes > 1:
		body = "Your session starts in " + strconv.Itoa(minutes) + " minutes"
	}
	return message{Title: crew, Body: body, URL: url, Tag: "session-" + store.UUIDString(session.ID)}
}
