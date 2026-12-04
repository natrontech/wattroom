// What the rest of the server may ask about live rooms: who is in one, how
// many are online, and where a given rider is standing. Read-only views
// over hub state, all of them taken under the hub's lock.
package hub

import (
	"cmp"
	"maps"
	"slices"
	"sort"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// occupied is the room at channel if anyone is connected to it — never creating
// one, unlike room(): an HTTP post must not start a ticker for nobody.
func (h *Hub) occupied(channel string) *channelState {
	h.mu.Lock()
	rm, ok := h.states[channel]
	h.mu.Unlock()
	if !ok {
		return nil
	}
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if len(rm.clients) == 0 {
		return nil
	}
	return rm
}

func (h *Hub) Presence(channel string) protocol.ChannelPresence {
	h.mu.Lock()
	rm, ok := h.states[channel]
	p := protocol.ChannelPresence{Phase: "idle", Voice: make([]string, 0, 4)}
	// Fold by rider, not by connection: two tabs are one person on the radar,
	// and a camera live in either of them is that person on camera (#293).
	names := make(map[string]string, len(h.voice[channel]))
	cameras := make(map[string]bool, len(h.voice[channel]))
	for _, entry := range h.voice[channel] {
		names[entry.rider] = entry.name
		cameras[entry.rider] = cameras[entry.rider] || entry.camera
	}
	for rider, name := range names {
		p.Voice = append(p.Voice, name)
		if cameras[rider] {
			p.Cameras = append(p.Cameras, name)
		}
	}
	h.mu.Unlock()
	sort.Strings(p.Voice)
	sort.Strings(p.Cameras)
	now := h.now()
	// Who left outlives the room: an empty channel still says who was here.
	if !ok {
		_, p.Left = h.visits.of(channel, nil, now)
		return p
	}
	rm.mu.Lock()
	defer rm.mu.Unlock()
	seen := make(map[string]struct{}, len(rm.clients))
	present := make([]protocol.Rider, 0, len(rm.clients))
	for c := range rm.clients {
		if _, dup := seen[c.rider.ID]; dup {
			continue
		}
		seen[c.rider.ID] = struct{}{}
		present = append(present, c.rider)
	}
	sort.Slice(present, func(i, j int) bool { return present[i].Name < present[j].Name })
	for _, rider := range present {
		p.Riders = append(p.Riders, rider.Name)
		p.RiderIDs = append(p.RiderIDs, rider.ID)
	}
	p.Connected = len(seen)
	p.Since, p.Left = h.visits.of(channel, p.RiderIDs, now)
	p.Riding, p.RidingIDs = rm.ridingLocked(now)
	for id := range rm.away {
		p.AwayIDs = append(p.AwayIDs, id)
	}
	slices.Sort(p.AwayIDs)
	state := rm.session.state(now)
	p.Phase = state.Phase
	if state.Phase == "countdown" || state.Phase == "running" || state.Phase == "paused" {
		// The late-join radar: enough to render "Openers · 32 min in".
		p.WorkoutName = state.WorkoutName
		p.ElapsedSec = state.Elapsed
	}
	return p
}

// Occupants is everyone standing in a voice channel right now, by account id
// and once each: a socket in its room or a connection in its call (#2808).
// It is who a gate change asks the gate about again, and the call counts as
// much as a socket does, since a rider can hear a channel with no socket open.
// h.mu is released before the room lock is taken, as in Presence.
func (h *Hub) Occupants(channel string) []string {
	h.mu.Lock()
	rm := h.states[channel]
	ids := h.voiceRidersLocked(channel)
	h.mu.Unlock()
	if rm != nil {
		rm.mu.Lock()
		for c := range rm.clients {
			ids[c.rider.ID] = struct{}{}
		}
		rm.mu.Unlock()
	}
	return slices.Sorted(maps.Keys(ids))
}

// LiveSession is the session running in a voice channel right now (#2438):
// false while none is counting down, running or paused. The riders are the
// session's own (ADR-0059): who joined it and stands in the channel now, by
// name and id. A spectator in the channel is not riding it (#2853). The
// channel's own live data, which the caller answers only to someone who may
// enter it.
func (h *Hub) LiveSession(channel string) (protocol.LiveSession, bool) {
	// Not occupied(): a session runs on in a channel whose riders all
	// dropped for a moment, and it is still live.
	h.mu.Lock()
	rm, ok := h.states[channel]
	h.mu.Unlock()
	if !ok {
		return protocol.LiveSession{}, false
	}
	return rm.liveSession(h.now(), false)
}

// liveSession is the room's session as the crew's live list reads it; idle
// too when idle is set, which a crew session's start line is. Takes rm.mu.
func (rm *channelState) liveSession(now time.Time, idle bool) (protocol.LiveSession, bool) {
	channel := rm.channel
	rm.mu.Lock()
	defer rm.mu.Unlock()
	state := rm.session.state(now)
	if !rm.session.open() || state.Phase == "idle" && !idle {
		return protocol.LiveSession{}, false
	}
	live := protocol.LiveSession{
		ID: state.ID, Channel: channel, Workout: state.WorkoutName, Phase: state.Phase, Elapsed: state.Elapsed,
		Coach: state.Coach, CoachName: state.CoachName, Riders: []string{}, RiderIDs: []string{},
	}
	// By rider, not by socket: two tabs are one person.
	present := map[string]protocol.Rider{}
	for c := range rm.clients {
		if rm.session.rides(c.rider.ID) {
			present[c.rider.ID] = c.rider
		}
	}
	riders := slices.SortedFunc(maps.Values(present), func(a, b protocol.Rider) int {
		return cmp.Or(cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID))
	})
	for _, rider := range riders {
		live.Riders = append(live.Riders, rider.Name)
		live.RiderIDs = append(live.RiderIDs, rider.ID)
	}
	return live, true
}

// OnlineCount is WhereIs without the who: how many distinct riders hold a
// lobby socket right now. The landing page's one live number — a count only,
// no identities, so it stays safe to serve to a signed-out visitor.
func (h *Hub) OnlineCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	seen := make(map[string]struct{}, len(h.lobby))
	for _, id := range h.lobby {
		seen[id] = struct{}{}
	}
	return len(seen)
}

// Looking is whether any of the rider's screens has WattRoom open and in
// view: what holds a push back (internal/push), since a rider looking at the
// app sees it there.
//
// ponytail: a scan of every lobby socket per question; index the lobby by
// rider if pushes ever outnumber sockets by much.
func (h *Hub) Looking(userID string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c, id := range h.lobby {
		if id != userID {
			continue
		}
		c.mu.Lock()
		away := c.away
		c.mu.Unlock()
		if !away {
			return true
		}
	}
	return false
}

// OnlineIDs is every rider holding a lobby socket right now, once each:
// whom the last-active sweep stamps (docs/spec/crew.md).
func (h *Hub) OnlineIDs() []string {
	h.mu.Lock()
	defer h.mu.Unlock()
	seen := make(map[string]struct{}, len(h.lobby))
	for _, id := range h.lobby {
		seen[id] = struct{}{}
	}
	return slices.Collect(maps.Keys(seen))
}

// WhereIs answers the friends panel (ADR-0012): who is online, and which room
// each of these users is connected to right now — live state only, persisted
// nowhere. Present in the map = online (the lobby socket, #251 — Slack's green
// dot); a non-empty value names the room. Lock, copy the room refs, unlock;
// then per-room lock to scan clients.
func (h *Hub) WhereIs(userIDs []string) map[string]string {
	wanted := make(map[string]struct{}, len(userIDs))
	for _, id := range userIDs {
		wanted[id] = struct{}{}
	}
	out := make(map[string]string, len(userIDs))
	h.mu.Lock()
	rooms := make(map[string]*channelState, len(h.states))
	for channel, rm := range h.states {
		rooms[channel] = rm
	}
	for _, id := range h.lobby {
		if _, ok := wanted[id]; ok {
			out[id] = ""
		}
	}
	h.mu.Unlock()

	for channel, rm := range rooms {
		rm.mu.Lock()
		for c := range rm.clients {
			if _, ok := wanted[c.rider.ID]; ok {
				out[c.rider.ID] = channel
			}
		}
		rm.mu.Unlock()
	}
	return out
}

// Riding answers the third state ADR-0012's 2026-09-09 amendment names, which
// WhereIs cannot: online, in a room, and RIDING. A rider standing in a room is
// not a rider pedalling in it, and the friends panel had no way to tell them
// apart — it reported "in a room" for both, while the room's own roster and a
// rider's page had the fact all along.
//
// Only pedalling riders appear; an absent id is simply not riding. "Pedalling"
// is `ridingLocked`'s window and nothing else (#1016) — the rider-facing word,
// never the deploy guard's looser "a trainer is talking", which stays
// `liveTrainersLocked`'s alone.
//
// Same shape and same lock order as WhereIs above — h.mu to copy the room
// refs, unlock, then one room lock at a time — so the two are safe to call
// back to back and neither can be the one that deadlocks.
func (h *Hub) Riding(userIDs []string) map[string]bool {
	wanted := make(map[string]struct{}, len(userIDs))
	for _, id := range userIDs {
		wanted[id] = struct{}{}
	}
	rooms := h.liveChannels()

	now := h.now()
	out := make(map[string]bool, len(userIDs))
	for _, rm := range rooms {
		rm.mu.Lock()
		_, ids := rm.ridingLocked(now)
		rm.mu.Unlock()
		for _, id := range ids {
			if _, ok := wanted[id]; ok {
				out[id] = true
			}
		}
	}
	return out
}
