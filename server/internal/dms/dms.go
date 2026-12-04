// Package dms is direct messages under ADR-0012's amendment (#208): they
// exist exactly where friendship exists — the accepted-friendship row is the
// permission, enforced in SQL on every send. Bounded like room chat. The
// reader's read cursor lives here so every device agrees (#2711), and is
// never shown to the peer: no read receipts.
package dms

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/budget"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// UserSource resolves the signed-in user — same shape rooms consumes.
type UserSource interface {
	RequireUser(w http.ResponseWriter, r *http.Request, signInMessage string) (db.User, bool)
}

// The ceilings on what one account may write (#1818): a friend who turns
// hostile, a compromised account or a scripted client could fill a thread
// as fast as HTTP allowed and park a gigabyte of images per pair. Engineering
// bounds, not SPEC numbers: a line a second is the room's own rule (#1762),
// and sixty pictures an hour is more than any conversation sends.
const (
	linesPerMinute = 60
	uploadsPerHour = 60
)

type Service struct {
	store *store.Store
	users UserSource
	live  Live
	log   *slog.Logger
	// Per account: sends, edits and reactions share one; uploads have their own.
	lines   *budget.Budget[pgtype.UUID]
	uploads *budget.Budget[pgtype.UUID]
	// One poke per pair per cooldown, the channel socket's own rule (#2721).
	pokes *budget.Budget[pokePair]
	// Web Push to the recipient's closed WattRoom; nil without VAPID keys.
	push Pusher
}

// Pusher is internal/push, as far as a conversation reaches it.
type Pusher interface {
	DirectMessage(to, from pgtype.UUID, fromName string, poke bool)
}

// SetPusher wires in Web Push after construction.
func (s *Service) SetPusher(p Pusher) { s.push = p }

// lengthRefusal is what a message outside the bounds is told, at both ends:
// too long, or nothing at all. One sentence, and the number in it is the
// number the check enforced — protocol/limits.go is where that number lives,
// and a prose copy of it drifts the way #1393 and #1986 did (#2240).
var lengthRefusal = fmt.Sprintf("A message is 1–%d characters.", protocol.MaxMessageChars)

// New takes the hub as live; nil leaves a poke to the thread's poll alone.
func New(st *store.Store, users UserSource, live Live, log *slog.Logger) *Service {
	return &Service{
		store: st, users: users, live: live, log: log,
		lines:   budget.New[pgtype.UUID](linesPerMinute, time.Minute),
		uploads: budget.New[pgtype.UUID](uploadsPerHour, time.Hour),
		pokes:   budget.New[pokePair](1, protocol.PokeCooldownSeconds*time.Second),
	}
}

// overLine answers 429 when the account has written its minute's worth. The
// copy does not blame the input: the rider's move is to wait (errors.md).
func (s *Service) overLine(w http.ResponseWriter, me pgtype.UUID) bool {
	if s.lines.Spend(me) {
		return false
	}
	httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited",
		"That is a lot of messages in one minute — a moment, then send it again.")
	return true
}

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/dms", s.handleHeads)
	mux.HandleFunc("GET /api/dms/{id}", s.handleThread)
	mux.HandleFunc("POST /api/dms/{id}", s.handleSend)
	mux.HandleFunc("POST /api/dms/{id}/read", s.handleRead)
	mux.HandleFunc("POST /api/dms/{id}/reactions", s.handleReact)
	mux.HandleFunc("POST /api/dms/{id}/poke", s.handlePoke)
	mux.HandleFunc("PATCH /api/dms/{id}/messages/{messageId}", s.handleEdit)
	mux.HandleFunc("DELETE /api/dms/{id}/messages/{messageId}", s.handleDelete)
	// Four segments, so neither collides with the thread routes above.
	mux.HandleFunc("POST /api/dms/{id}/images", s.handleImageUpload)
	mux.HandleFunc("GET /api/dms/images/{id}", s.handleImage)
}

func (s *Service) peer(w http.ResponseWriter, r *http.Request) (db.User, pgtype.UUID, bool) {
	me, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return db.User{}, pgtype.UUID{}, false
	}
	peer, err := store.ParseUUID(r.PathValue("id"))
	if err != nil || peer == me.ID {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That is not someone you can message.")
		return db.User{}, pgtype.UUID{}, false
	}
	return me, peer, true
}

func (s *Service) handleSend(w http.ResponseWriter, r *http.Request) {
	me, peer, ok := s.peer(w, r)
	if !ok || s.overLine(w, me.ID) {
		return
	}
	var req struct {
		Text    string `json:"text"`
		ImageID string `json:"imageId"`
		// A temporary line's timer in seconds (#2644); absent for one that stays.
		ExpiresIn int `json:"expiresIn"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	text := strings.TrimSpace(req.Text)
	if utf8.RuneCountInString(text) > protocol.MaxMessageChars {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", lengthRefusal, "text")
		return
	}
	if httpx.BadTimer(w, req.ExpiresIn) {
		return
	}
	// An image is a message body of its own (#285), so text is only required
	// when there is nothing else to send.
	image, imageErr := store.ParseUUID(req.ImageID)
	if req.ImageID != "" && imageErr != nil {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", "That image could not be attached.", "imageId")
		return
	}
	if text == "" && req.ImageID == "" {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", lengthRefusal, "text")
		return
	}
	expires := store.ExpiresAt(time.Now(), req.ExpiresIn)
	sent, err := s.store.Queries.SendDm(r.Context(), db.SendDmParams{
		SenderID: me.ID, RecipientID: peer, Text: text, ImageID: image,
		ExpiresAt: expires,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// Zero rows back = the friendship gate refused — the one way a valid
		// request lands here.
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can only message accepted friends.")
		return
	}
	if err != nil {
		// Not "not friends": the database did not answer (audit 2026-09-09).
		httpx.Fail(w, s.log, "dm send failed", err, "The message could not be sent. Try again.", "user", store.UUIDString(me.ID))
		return
	}
	if err := s.store.Queries.PruneDms(r.Context(), db.PruneDmsParams{
		Column1: me.ID, Column2: peer, Keep: protocol.MaxChannelLines,
	}); err != nil {
		s.log.Warn("prune dms", "err", err)
	}
	s.pruneImages(r, me.ID, peer)
	s.changed(me.ID, peer)
	if s.push != nil {
		s.push.DirectMessage(peer, me.ID, me.DisplayName, false)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"id": store.UUIDString(sent.ID), "at": sent.CreatedAt.Time.UnixMilli(),
		"expiresAt": store.Millis(expires),
	})
}

// handleEdit rewrites a message the caller sent (#865) — the DM twin of
// chat's handleEdit, with the same two rules: sender only, text only. Like a
// reaction here, there is no live wire to announce it on; the peer picks the
// new text up on their next poll.
// handleDelete takes back a line the caller sent (#2418). Sender only —
// there is no owner of a conversation, and deleting the other person's words
// from their own thread is not a power a DM has.
//
// It leaves a tombstone where a room line vanishes (#2417). Two reasons: a
// DM is polled, so "gone" cannot be expressed by absence from an
// `after`-narrowed page; and a message silently disappearing from a
// two-person thread reads as "did I imagine that?" — every messenger that
// has faced it tombstones a DM and vanishes a channel line.
func (s *Service) handleDelete(w http.ResponseWriter, r *http.Request) {
	me, peer, ok := s.peer(w, r)
	if !ok || s.overLine(w, me.ID) {
		return
	}
	mid, err := store.ParseUUID(r.PathValue("messageId"))
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	msg, err := s.store.Queries.GetDmMessage(r.Context(), db.GetDmMessageParams{
		ID: mid, Column2: me.ID, Column3: peer,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "dm message lookup", err, "The message could not be read. Try again.", "user", store.UUIDString(me.ID))
		return
	}
	if msg.SenderID != me.ID {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can only delete your own messages.")
		return
	}
	deleted, err := s.store.Queries.DeleteDmMessage(r.Context(), db.DeleteDmMessageParams{
		ID: mid, SenderID: me.ID, Column3: peer,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// Already a tombstone: the statement guards on deleted_at, so a
		// second delete stamps nothing rather than moving the time.
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "dm delete", err, "The message could not be deleted. Try again.", "user", store.UUIDString(me.ID))
		return
	}
	s.changed(me.ID, peer)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"messageId": store.UUIDString(mid), "deletedAt": store.Millis(deleted),
	})
}

func (s *Service) handleEdit(w http.ResponseWriter, r *http.Request) {
	me, peer, ok := s.peer(w, r)
	if !ok || s.overLine(w, me.ID) {
		return
	}
	mid, err := store.ParseUUID(r.PathValue("messageId"))
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	var req struct {
		Text string `json:"text"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	text := strings.TrimSpace(req.Text)
	if utf8.RuneCountInString(text) > protocol.MaxMessageChars {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", lengthRefusal, "text")
		return
	}
	msg, err := s.store.Queries.GetDmMessage(r.Context(), db.GetDmMessageParams{
		ID: mid, Column2: me.ID, Column3: peer,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// Pair-scoped read: not this conversation's message, or none at all.
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	if err != nil {
		// Not "no such message": the database did not answer (#1984).
		httpx.Fail(w, s.log, "dm message lookup", err, "The message could not be read. Try again.", "user", store.UUIDString(me.ID))
		return
	}
	if msg.SenderID != me.ID {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can only edit your own messages.")
		return
	}
	// An image is a message body of its own (#285), so the words may go —
	// but a text-only line cannot be edited down to nothing.
	if text == "" && !msg.ImageID.Valid {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", lengthRefusal, "text")
		return
	}
	edited, err := s.store.Queries.EditDmMessage(r.Context(), db.EditDmMessageParams{
		ID: mid, SenderID: me.ID, Column3: peer, Text: text,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "dm edit", err, "The edit could not be saved. Try again.", "user", store.UUIDString(me.ID))
		return
	}
	s.changed(me.ID, peer)
	httpx.WriteJSON(w, http.StatusOK, protocol.ChatEdit{
		MessageID: store.UUIDString(mid), Text: text, EditedAt: store.Millis(edited),
	})
}

// handleReact toggles the caller's reaction on a message in this thread
// (#777, follow-up from #672) — the DM twin of chat's handleReact. Unlike a
// room, a DM has no live tick to ride: the change is only ever picked up by
// the peer's next poll (thread.svelte.ts refreshes reactions every load).
func (s *Service) handleReact(w http.ResponseWriter, r *http.Request) {
	me, peer, ok := s.peer(w, r)
	if !ok || s.overLine(w, me.ID) {
		return
	}
	var req struct {
		MessageID string `json:"messageId"`
		Emoji     string `json:"emoji"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	if !protocol.IsReaction(req.Emoji) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"That is not a reaction this thread speaks.", "emoji")
		return
	}
	mid, err := store.ParseUUID(req.MessageID)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
		return
	}
	added, err := s.store.Queries.AddDmReaction(r.Context(), db.AddDmReactionParams{
		MessageID: mid, UserID: me.ID, Emoji: req.Emoji, Column4: me.ID, Column5: peer,
	})
	if err != nil {
		httpx.Fail(w, s.log, "add dm reaction", err, "The reaction could not be saved.", "user", store.UUIDString(me.ID))
		return
	}
	isAdd := added > 0
	if !isAdd {
		removed, err := s.store.Queries.RemoveDmReaction(r.Context(), db.RemoveDmReactionParams{
			MessageID: mid, UserID: me.ID, Emoji: req.Emoji, Column4: me.ID, Column5: peer,
		})
		if err != nil {
			httpx.Fail(w, s.log, "remove dm reaction", err, "The reaction could not be saved.", "user", store.UUIDString(me.ID))
			return
		}
		if removed == 0 {
			// Neither added nor removed: the message is not in this pair's
			// thread — same 404 the insert's own scoping would produce.
			httpx.WriteError(w, http.StatusNotFound, "not_found", "No such message in this conversation.")
			return
		}
	}
	count, err := s.store.Queries.CountDmReaction(r.Context(), db.CountDmReactionParams{
		MessageID: mid, Emoji: req.Emoji, Viewer: me.ID,
	})
	if err != nil {
		httpx.Fail(w, s.log, "count dm reaction", err, "The reaction could not be saved.")
		return
	}
	s.changed(me.ID, peer)
	httpx.WriteJSON(w, http.StatusOK, protocol.ChatReactionCount{
		MessageID: req.MessageID, Emoji: req.Emoji, Count: int(count),
		By: store.UUIDString(me.ID), Added: isAdd,
	})
}
