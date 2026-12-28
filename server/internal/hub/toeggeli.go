package hub

import (
	"encoding/json"
	"log/slog"
	"strings"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/safego"
)

// ToeggeliKeeper keeps a match won at a voice channel's table on its crew's
// board. Defined here, where it is consumed; crews implements it. Won returns
// at once: the write happens off the hub's goroutines.
type ToeggeliKeeper interface {
	Won(channel, rider string)
}

// SetToeggeliKeeper wires the store that keeps the table's wins.
func (h *Hub) SetToeggeliKeeper(k ToeggeliKeeper) { h.toeggeliKeep = k }

// A challenge stands this long, and a rider may send one this often.
const (
	toeggeliInviteFor = 30 * time.Second
	toeggeliInviteGap = 2 * time.Second
)

type toeggeliInvite struct {
	from, fromName, to string
	until              time.Time
	// Across a hidden pair (#3202): the sender's alone, its answers too.
	unseen bool
}

// frame is the challenge as a screen gets it, standing or gone.
func (i toeggeliInvite) frame(gone bool) protocol.ServerMessage {
	inv := protocol.ToeggeliInvite{From: i.from, To: i.to, Gone: gone}
	if !gone {
		inv.FromName, inv.Until = i.fromName, i.until.UnixMilli()
	}
	return protocol.ServerMessage{Invite: &inv}
}

// shownTo is whether a rider's screens know of the challenge.
func (i toeggeliInvite) shownTo(rider string) bool {
	return rider == i.from || (rider == i.to && !i.unseen)
}

// toeggeli takes a rider's move at the room's table football.
func (h *Hub) toeggeli(c *client, rm *channelState, rider protocol.Rider, cmd protocol.ToeggeliCommand) {
	switch cmd.Op {
	case protocol.ToeggeliMove:
		rm.mu.Lock()
		if rm.table != nil {
			rm.table.move(rider.ID, cmd.Y, cmd.Kick)
		}
		rm.mu.Unlock()
	case protocol.ToeggeliChallenge:
		h.challenge(c, rm, rider, strings.TrimSpace(cmd.To))
	case protocol.ToeggeliAccept:
		h.acceptChallenge(c, rm, rider, strings.TrimSpace(cmd.To))
	case protocol.ToeggeliDecline:
		from := strings.TrimSpace(cmd.To)
		rm.mu.Lock()
		rm.dropInvitesLocked(h.log, rider.ID, from)
		rm.mu.Unlock()
	case protocol.ToeggeliLeave:
		rm.mu.Lock()
		if t := rm.table; t != nil && t.state.Phase != protocol.ToeggeliOver &&
			(t.state.Left == rider.ID || t.state.Right == rider.ID) {
			t.state.Ended = "left"
			t.state.Winner = ""
			t.state.Phase = protocol.ToeggeliOver
			t.pause = 0
		}
		rm.mu.Unlock()
	default:
		h.writeError(c, "validation_error", "That is not a move at the table.")
	}
}

func (h *Hub) challenge(c *client, rm *channelState, rider protocol.Rider, to string) {
	if to == "" || to == rider.ID {
		h.writeError(c, "validation_error", "Pick someone in the voice channel to play.")
		return
	}
	if !rm.hasRider(to) {
		h.writeError(c, "invalid_request", "That rider is no longer in this voice channel.")
		return
	}
	if !rm.allow("toeggeli", rider.ID, h.now(), toeggeliInviteGap) {
		h.writeError(c, "rate_limited", "One challenge at a time: wait a moment and ask again.")
		return
	}
	// Across a hidden pair the challenge goes nowhere, and the sender is
	// answered as if it landed (#3202).
	inv := toeggeliInvite{
		from: rider.ID, fromName: rider.Name, to: to,
		until: h.now().Add(toeggeliInviteFor), unseen: rm.hides(rider.ID, to),
	}
	rm.mu.Lock()
	if rm.table != nil {
		rm.mu.Unlock()
		h.writeError(c, "conflict", "The table is taken. Watch this match and challenge the winner.")
		return
	}
	// One challenge at a time: a new one takes the last one back.
	if last, ok := rm.invites[rider.ID]; ok {
		rm.sayInviteLocked(h.log, last, true)
	}
	if rm.invites == nil {
		rm.invites = make(map[string]toeggeliInvite)
	}
	rm.invites[rider.ID] = inv
	rm.sayInviteLocked(h.log, inv, false)
	rm.mu.Unlock()
}

func (h *Hub) acceptChallenge(c *client, rm *channelState, rider protocol.Rider, from string) {
	now := h.now()
	rm.mu.Lock()
	inv, ok := rm.invites[from]
	if !ok || inv.to != rider.ID || inv.unseen || !now.Before(inv.until) {
		rm.mu.Unlock()
		h.writeError(c, "invalid_request", "That challenge has lapsed. Ask for a new one.")
		return
	}
	if rm.table != nil {
		rm.mu.Unlock()
		h.writeError(c, "conflict", "The table is taken. Watch this match and challenge the winner.")
		return
	}
	fromName := ""
	for cl := range rm.clients {
		if cl.rider.ID == from {
			fromName = cl.rider.Name
		}
	}
	if fromName == "" {
		rm.mu.Unlock()
		h.writeError(c, "invalid_request", "That rider is no longer in this voice channel.")
		return
	}
	// Every challenge either of them sent or was sent goes with the match.
	rm.dropInvitesLocked(h.log, from, "")
	rm.dropInvitesLocked(h.log, rider.ID, "")
	t := newTable(from, fromName, rider.ID, rider.Name)
	rm.table = t
	rm.mu.Unlock()
	h.playToeggeli(rm, t)
}

// dropInvitesLocked takes back the challenges between a rider and another,
// both ways; an empty other is everyone. The caller holds rm.mu.
func (rm *channelState) dropInvitesLocked(log *slog.Logger, rider, other string) {
	for from, inv := range rm.invites {
		mine := from == rider && (other == "" || inv.to == other)
		theirs := inv.to == rider && (other == "" || from == other)
		if mine || theirs {
			delete(rm.invites, from)
			rm.sayInviteLocked(log, inv, true)
		}
	}
}

// lapseInvitesLocked drops the challenges whose time is up. The caller holds rm.mu.
func (rm *channelState) lapseInvitesLocked(log *slog.Logger, now time.Time) {
	for from, inv := range rm.invites {
		if !now.Before(inv.until) {
			delete(rm.invites, from)
			rm.sayInviteLocked(log, inv, true)
		}
	}
}

// sayInviteLocked puts a challenge on the screens that show it, or takes it
// off them. The caller holds rm.mu, so a screen hears them in the order they
// happened; a send only queues.
func (rm *channelState) sayInviteLocked(log *slog.Logger, inv toeggeliInvite, gone bool) {
	var to []*client
	for c := range rm.clients {
		if inv.shownTo(c.rider.ID) {
			to = append(to, c)
		}
	}
	sendAll(log, to, inv.frame(gone))
}

// sayInvitesTo tells a socket that has just joined which challenges stand for
// its rider: a reconnect starts with none.
func (rm *channelState) sayInvitesTo(log *slog.Logger, c *client) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	for _, inv := range rm.invites {
		if inv.shownTo(c.rider.ID) {
			sendAll(log, []*client{c}, inv.frame(false))
		}
	}
}

func sendAll(log *slog.Logger, to []*client, msg protocol.ServerMessage) {
	frame, err := json.Marshal(msg)
	if err != nil {
		logger(log).Error("table message could not be marshalled", "err", err)
		return
	}
	for _, c := range to {
		c.send(frame)
	}
}

// playToeggeli runs a match toeggeliHz times a second and sends it to
// everyone in the channel. It returns once the result has shown, when the
// table holds another match, or when the channel closes.
func (h *Hub) playToeggeli(rm *channelState, t *table) {
	safego.Go(h.log, "toeggeli "+rm.channel, func() {
		ticker := time.NewTicker(time.Second / toeggeliHz)
		defer ticker.Stop()
		for {
			select {
			case <-rm.stop:
				return
			case <-ticker.C:
			}
			rm.mu.Lock()
			if rm.table != t {
				rm.mu.Unlock()
				return
			}
			_, over := t.step(1.0 / toeggeliHz)
			// A player gone from the channel ends it, with no winner.
			if t.state.Phase != protocol.ToeggeliOver &&
				(!rm.presentLocked(t.state.Left) || !rm.presentLocked(t.state.Right)) {
				t.state.Ended, t.state.Winner, t.state.Phase, t.pause = "left", "", protocol.ToeggeliOver, 0
			}
			state := t.state
			done := t.done()
			if done {
				rm.table = nil
				state.Phase = protocol.ToeggeliCleared
			}
			everyone := rm.socketsAllLocked()
			rm.mu.Unlock()
			sendAll(h.log, everyone, protocol.ServerMessage{Toeggeli: &state})
			if over && state.Winner != "" && h.toeggeliKeep != nil {
				h.toeggeliKeep.Won(rm.channel, state.Winner)
			}
			if done {
				return
			}
		}
	})
}

// socketsAllLocked is every socket in the channel. The caller holds rm.mu.
func (rm *channelState) socketsAllLocked() []*client {
	out := make([]*client, 0, len(rm.clients))
	for c := range rm.clients {
		out = append(out, c)
	}
	return out
}
