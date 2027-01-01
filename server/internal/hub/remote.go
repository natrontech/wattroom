package hub

import (
	"time"
	"unicode/utf8"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// remoteMinGap is the ceiling on one rider's remote presses per action,
// the shifter's own gap.
const remoteMinGap = 100 * time.Millisecond

// bunched is how many frames may come right behind the first, since Wi-Fi
// delivers what was sent apart together. Each tap on Easier or Harder is a gear
// the rider asked for, as many as the riding screen's shifter queues
// (SHIFTER.queue, web/src/lib/ride/shifter.ts), and the last of a riding
// screen's answers is the one the phone must end on.
const bunched = 3

// remoteAhead is how far past remoteMinGap a press may run. Only the shifts:
// a second TV or Pause in the same instant would undo the first.
func remoteAhead(action string) time.Duration {
	if action == "easier" || action == "harder" {
		return bunched * remoteMinGap
	}
	return 0
}

// paced says whether a press at now keeps to one per min, counting up to ahead
// of it as early rather than too many, and where the next is counted from.
func paced(last, now time.Time, min, ahead time.Duration) (time.Time, bool) {
	next := last.Add(min)
	if next.Before(now) {
		next = now
	}
	return next, next.Sub(now) <= ahead
}

// remote relays a phone remote's press to the one tab of the same rider that
// holds the trainer (#3217). Not the tick and not the room: the holder's
// sockets get it from here, through their own write queue.
//
// A refused tap is answered (errors.md): the rider is watching for it.
func (h *Hub) remote(c *client, rm *channelState, rider protocol.Rider, cmd protocol.RemoteCommand) {
	if !protocol.IsRemoteAction(cmd.Action) {
		h.writeError(c, "remote_validation_error", "That is not something the remote can do.")
		return
	}
	if !rm.allowAhead("remote:"+cmd.Action, rider.ID, h.now(), remoteMinGap, remoteAhead(cmd.Action)) {
		h.writeError(c, "remote_rate_limited", "That was quick — give the remote a moment.")
		return
	}
	holders := rm.remoteHolders(c)
	if len(holders) == 0 {
		h.writeError(c, "remote_conflict", "No ride is running on another of your screens.")
		return
	}
	frame := protocol.ServerMessage{Remote: &cmd}
	for _, holder := range holders {
		holder.sendJSON(h.log, frame)
	}
}

// remoteHolders is the sockets of the sender's rider on the tab holding the
// trainer, never the sender's own tab.
func (rm *channelState) remoteHolders(from *client) []*client {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	owner, taken := rm.claims[from.rider.ID]["trainer"]
	if !taken || owner.tab == tabOf(from) {
		return nil
	}
	var out []*client
	for other := range rm.clients {
		if other.rider.ID == from.rider.ID && tabOf(other) == owner.tab {
			out = append(out, other)
		}
	}
	return out
}

// tabOf is a socket's tab label, or its own identity when it sent none.
func tabOf(c *client) string {
	if c.tab != "" {
		return c.tab
	}
	return c.tabFallback()
}

// gearState forwards the trainer-holding tab's gear to the rider's other
// screens (#3217). Only the holder may speak it, so a phone cannot put a gear
// on the desktop's remote. Quiet when refused: the holder sends it on its own.
//
// A holder with no ride running says Idle after a shift tap (#3334), and the
// phone hears why in the hub's words, never the holder's.
func (h *Hub) gearState(c *client, rm *channelState, rider protocol.Rider, g protocol.GearState) {
	if g.Idle {
		h.fromHolder(c, rm, rider, "gear", protocol.ServerMessage{
			Error: &protocol.Error{Code: "remote_conflict", Message: "Start riding to shift from here."},
		})
		return
	}
	if g.Label == "" || utf8.RuneCountInString(g.Label) > protocol.MaxGearLabel {
		return
	}
	h.fromHolder(c, rm, rider, "gear", protocol.ServerMessage{Gear: &g})
}

// pauseState forwards the holder's pause state the same way gearState does.
func (h *Hub) pauseState(c *client, rm *channelState, rider protocol.Rider, p protocol.PauseState) {
	h.fromHolder(c, rm, rider, "pause", protocol.ServerMessage{Pause: &p})
}

// viewState forwards the holder's page and view the same way gearState
// does (#4223), its page bounded as the gear's label is.
func (h *Hub) viewState(c *client, rm *channelState, rider protocol.Rider, v protocol.ViewState) {
	if !v.Valid() {
		return
	}
	h.fromHolder(c, rm, rider, "view", protocol.ServerMessage{View: &v})
}

// fromHolder sends frame to the rider's screens other than the
// trainer-holding tab, and only when c is that tab. The holder check comes
// before the rate limit: the rider's screens share one slot per kind, and one
// that is not the holder must not use it up (#4822).
func (h *Hub) fromHolder(c *client, rm *channelState, rider protocol.Rider, kind string, frame protocol.ServerMessage) {
	rm.mu.Lock()
	owner, taken := rm.claims[rider.ID]["trainer"]
	if !taken || owner.tab != tabOf(c) {
		rm.mu.Unlock()
		return
	}
	var others []*client
	for other := range rm.clients {
		if other.rider.ID == rider.ID && tabOf(other) != owner.tab {
			others = append(others, other)
		}
	}
	rm.mu.Unlock()
	if !rm.allowAhead(kind, rider.ID, h.now(), remoteMinGap, bunched*remoteMinGap) {
		return
	}
	for _, other := range others {
		other.sendJSON(h.log, frame)
	}
}
