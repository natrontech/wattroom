// Voice and camera presence. LiveKit is the source of truth and tells the
// server who is connected (webhooks and the periodic sync); the room only
// mirrors that into the tick and the voice-time accrual. Nothing here
// carries audio: the media is LiveKit's, transit-only and never recorded
// (WATTROOM.md), and this process only ever learns who is on it.
package hub

import (
	"maps"
	"slices"
	"sort"
	"time"

	"github.com/natrontech/wattroom/server/internal/av"
)

// voiceEntry remembers when the join was reported, so a reconcile sweep
// cannot prune a rider who joined after its snapshot was taken — and whether
// their camera is live (#251, track_published).
type voiceEntry struct {
	// One entry per LiveKit connection, keyed by identity — a rider with two
	// tabs open holds two (#293), so a leave from one must not blank the
	// other. `rider` is who they all belong to.
	rider    string
	name     string
	joinedAt time.Time
	camera   bool
}

// VoiceJoined/VoiceLeft feed the sidebar radar (#149) from LiveKit's
// webhooks — who is in the voice channel, before you enter the room. Keyed
// by identity so a double event cannot duplicate a name; the map is
// hub-owned like every other piece of live state.
func (h *Hub) VoiceJoined(channel, identity, name string) {
	h.mu.Lock()
	// The channel's first voice connection opens its call, and the riders who
	// may enter it can be told (SetCallStarted). Webhooks only: the sync that
	// refills the map after a restart is not a call starting.
	first := len(h.voice[channel]) == 0
	if h.voice[channel] == nil {
		h.voice[channel] = make(map[string]voiceEntry, 4)
	}
	// Merge, don't overwrite: a camera flag set by an early track_published
	// must survive the participant_joined that follows it.
	entry := h.voice[channel][identity]
	entry.rider = av.RiderID(identity)
	entry.name = name
	if entry.joinedAt.IsZero() {
		entry.joinedAt = h.now()
	}
	h.voice[channel][identity] = entry
	after := h.voiceChangedLocked(channel, entry.rider)
	started := h.callStarted
	h.mu.Unlock()
	after()
	if first && started != nil {
		started(channel, entry.rider, name)
	}
}

// SetCallStarted wires in who hears that a call opened (internal/push).
func (h *Hub) SetCallStarted(f func(channel, rider, name string)) {
	h.mu.Lock()
	h.callStarted = f
	h.mu.Unlock()
}

func (h *Hub) VoiceLeft(channel, identity string) {
	h.mu.Lock()
	gone := h.voice[channel][identity].rider
	delete(h.voice[channel], identity)
	if len(h.voice[channel]) == 0 {
		delete(h.voice, channel)
	}
	after := h.voiceChangedLocked(channel, gone)
	h.mu.Unlock()
	after()
}

// voiceRidersLocked folds a room's voice entries to rider ids — two tabs are
// one rider. The caller holds h.mu.
func (h *Hub) voiceRidersLocked(channel string) map[string]struct{} {
	riders := make(map[string]struct{}, len(h.voice[channel]))
	for _, entry := range h.voice[channel] {
		riders[entry.rider] = struct{}{}
	}
	return riders
}

// voiceChangedLocked hands back what to do once h.mu is released: tell who
// the change concerns — the channel's riders and the friends of the ones who
// moved (#2324) — and tell the live room who is in voice now (#467). Neither
// the room lock nor the lookup happens under the hub lock — same discipline
// as Presence.
func (h *Hub) voiceChangedLocked(channel string, moved ...string) func() {
	tell := func() { h.tellChannel(channel, moved...) }
	rm, live := h.states[channel]
	if !live {
		return tell
	}
	riders := h.voiceRidersLocked(channel)
	return func() {
		tell()
		rm.setVoice(riders)
	}
}

// VoiceCompany is every rider in any voice channel right now, and whether
// another rider is in one with them — the lounge-XP ticker's input (#467).
// A rider's own second tab is no company. Lock, copy, unlock.
func (h *Hub) VoiceCompany() map[string]bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	company := make(map[string]bool)
	for channel := range h.voice {
		here := h.voiceRidersLocked(channel)
		for id := range here {
			company[id] = company[id] || len(here) >= togetherAt
		}
	}
	return company
}

// voiceChannelsOfLocked is every voice channel LiveKit has reported the rider
// in, from any of their connections (#2807). The caller holds h.mu; the set is
// the caller's to keep.
func (h *Hub) voiceChannelsOfLocked(riderID string) map[string]struct{} {
	channels := make(map[string]struct{})
	for channel, entries := range h.voice {
		for _, entry := range entries {
			if entry.rider == riderID {
				channels[channel] = struct{}{}
				break
			}
		}
	}
	return channels
}

// VoiceCamera flips one participant's camera flag (#251) — track_published /
// track_unpublished. Upserts: the track event can beat the join webhook, and
// a live camera implies presence in the voice room anyway.
func (h *Hub) VoiceCamera(channel, identity, name string, on bool) {
	h.mu.Lock()
	entry, ok := h.voice[channel][identity]
	if !ok && !on {
		h.mu.Unlock()
		return
	}
	if !ok {
		entry = voiceEntry{rider: av.RiderID(identity), name: name, joinedAt: h.now()}
	}
	entry.camera = on
	if h.voice[channel] == nil {
		h.voice[channel] = make(map[string]voiceEntry, 4)
	}
	h.voice[channel][identity] = entry
	// A camera moves nobody on a friends list: it never shows voice or
	// camera state (ADR-0012) — the channel's own riders are the audience.
	after := h.voiceChangedLocked(channel)
	h.mu.Unlock()
	after()
}

// VoiceRoomClosed clears a whole room's voice state (room_finished).
func (h *Hub) VoiceRoomClosed(channel string) {
	h.mu.Lock()
	gone := h.voiceRidersLocked(channel)
	delete(h.voice, channel)
	after := h.voiceChangedLocked(channel, slices.Collect(maps.Keys(gone))...)
	h.mu.Unlock()
	after()
}

// VoiceRooms lists the rooms the radar currently shows anyone in — the
// reconciler's work list. Lock, copy, unlock.
func (h *Hub) VoiceRooms() []string {
	h.mu.Lock()
	defer h.mu.Unlock()
	channels := make([]string, 0, len(h.voice))
	for channel := range h.voice {
		channels = append(channels, channel)
	}
	return channels
}

// VoiceSync applies LiveKit's actual participant list (#234): a hard-crashed
// LiveKit never sends participant_left, so identities it no longer knows are
// pruned — unless they joined after the snapshot at `since` was requested —
// and anyone a lost webhook missed is added.
func (h *Hub) VoiceSync(channel string, present map[string]string, since time.Time) {
	h.mu.Lock()
	after := func() {}
	defer func() { h.mu.Unlock(); after() }()
	var moved []string
	for identity, entry := range h.voice[channel] {
		if _, ok := present[identity]; !ok && entry.joinedAt.Before(since) {
			delete(h.voice[channel], identity)
			moved = append(moved, entry.rider)
		}
	}
	for identity, name := range present {
		if _, ok := h.voice[channel][identity]; ok {
			continue
		}
		if h.voice[channel] == nil {
			h.voice[channel] = make(map[string]voiceEntry, len(present))
		}
		h.voice[channel][identity] = voiceEntry{rider: av.RiderID(identity), name: name, joinedAt: h.now()}
		moved = append(moved, av.RiderID(identity))
	}
	if len(h.voice[channel]) == 0 {
		delete(h.voice, channel)
	}
	if len(moved) > 0 {
		after = h.voiceChangedLocked(channel, moved...)
	}
}

// setVoice replaces who the hub says is in the channel (#467).
func (rm *channelState) setVoice(riders map[string]struct{}) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	rm.voiceNow = riders
}

// voiceIDsLocked is who the hub says is in the channel, in the shape the tick
// carries it. Sorted so a tick does not churn on map order. Caller holds rm.mu.
func (rm *channelState) voiceIDsLocked() []string {
	if len(rm.voiceNow) == 0 {
		return nil
	}
	ids := make([]string, 0, len(rm.voiceNow))
	for id := range rm.voiceNow {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids
}

// accrueVoiceLocked adds one tick's worth of voice time to everyone in the
// channel while the timeline runs (#467). Caller holds rm.mu.
func (rm *channelState) accrueVoiceLocked(phase string, dt time.Duration) {
	if phase != "running" {
		return
	}
	for id := range rm.voiceNow {
		rm.voiceMs[id] += dt.Milliseconds()
	}
}
