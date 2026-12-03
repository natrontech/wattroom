package hub

import (
	"slices"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// LoungeKeeper keeps a voice channel's room between calls. Defined here, where
// it is consumed; channels.LoungeKeeper implements it. Load may wait on the
// database, so it runs off the hub's locks; Save returns at once. Nil means no
// database, and a room lasts as long as the channel is up.
type LoungeKeeper interface {
	Load(channel string) (protocol.LoungeState, bool)
	Save(channel string, state protocol.LoungeState)
}

// SetLoungeKeeper wires the store that keeps the rooms.
func (h *Hub) SetLoungeKeeper(k LoungeKeeper) { h.loungeKeep = k }

// loungeMinGap bounds how often one rider may flip the lounge. It is a tap
// with nothing to answer (errors.md, fire-and-forget), so one over the limit
// drops in silence.
const loungeMinGap = 250 * time.Millisecond

// lounge takes a rider's flip of the lamp, the weather or the stove, a pet of
// the cat, a mood, or a pick or skip of house radio (ADR-0094). Anyone in
// the channel may: like the roadside, it paints and never reaches a ride.
func (h *Hub) lounge(rm *channelState, rider protocol.Rider, want protocol.LoungeState) {
	if !rm.allow("lounge", rider.ID, h.now(), loungeMinGap) {
		return
	}
	if want.Advent > h.lastDoor() {
		want.Advent = ""
	}
	rm.setLounge(want)
	if h.loungeKeep != nil {
		h.loungeKeep.Save(rm.channel, rm.keptLounge())
	}
}

// loungeOp takes a rider's change to part of the lounge and applies it to
// the hub's own copy, so a flip lands whatever anyone else flipped in the
// same tick.
func (h *Hub) loungeOp(rm *channelState, rider protocol.Rider, op protocol.LoungeOp) {
	if !rm.allow("lounge", rider.ID, h.now(), loungeMinGap) {
		return
	}
	if op.Advent != nil && *op.Advent > h.lastDoor() {
		op.Advent = nil
	}
	rm.applyLounge(op)
	if h.loungeKeep != nil {
		h.loungeKeep.Save(rm.channel, rm.keptLounge())
	}
}

// applyLounge changes what the op names on the room as it is now, through
// setLounge's checks: a value outside its closed set leaves that part as it
// was.
func (rm *channelState) applyLounge(op protocol.LoungeOp) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	want := rm.lounge
	if op.LampOff != nil {
		want.LampOff = *op.LampOff
	}
	if op.Weather != nil {
		want.Weather = *op.Weather
		if want.Weather == "" {
			want.Weather = "rain"
		}
	}
	if op.Fire != nil {
		want.Fire = *op.Fire
	}
	if op.Mood != nil {
		want.Mood = *op.Mood
	}
	if op.RadioStyle != nil {
		want.RadioStyle = *op.RadioStyle
	}
	if op.RadioShiftMs != nil {
		want.RadioShiftMs = *op.RadioShiftMs
	}
	if op.Pet {
		want.Pets++
	}
	if op.Advent != nil {
		want.Advent = *op.Advent
	}
	rm.setLoungeLocked(want)
}

// lastDoor is the latest advent door a rider may open: paint, but no door
// opens much before its day. Tomorrow in UTC covers Zurich's date at any hour.
func (h *Hub) lastDoor() string {
	return h.now().Add(24 * time.Hour).UTC().Format(time.DateOnly)
}

// room takes a rider's move in the cozy room: a seat, an emote, or a flip of
// the room itself.
func (h *Hub) room(rm *channelState, rider protocol.Rider, act protocol.RoomAct) {
	if act.Lounge != nil {
		h.loungeOp(rm, rider, *act.Lounge)
	}
	if (act.Seat != nil || act.Emote != "") && rm.allow("room", rider.ID, h.now(), loungeMinGap) &&
		rm.setRoom(rider.ID, act, h.now()) && h.loungeKeep != nil {
		h.loungeKeep.Save(rm.channel, rm.keptLounge())
	}
}

// smashTogether is how close two riders' smashes must fall to break the
// Escalade marmite: one alone only cracks it.
const smashTogether = 3 * time.Second

// emoteHolds is how long an emote shows. Long enough to be seen on a 1 Hz tick.
const emoteHolds = 6 * time.Second

// roomEmote is what a rider is doing for a moment.
type roomEmote struct {
	kind, to string
	seq      int
	until    time.Time
}

// setRoom records the move. A seat out of range lets the room seat them, and
// an emote outside the closed set is dropped: both are paint from a client
// this server may be older than. It says whether the move smashed the marmite.
func (rm *channelState) setRoom(rider string, act protocol.RoomAct, now time.Time) (smashed bool) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if act.Seat != nil {
		if *act.Seat > 0 && *act.Seat <= protocol.MaxRoomSeat {
			rm.seats[rider] = *act.Seat
		} else {
			delete(rm.seats, rider)
		}
	}
	if !slices.Contains(protocol.LoungeEmotes, act.Emote) {
		return false
	}
	if act.Emote == "smash" {
		for other, e := range rm.emotes {
			if other != rider && e.kind == "smash" && now.Sub(e.until.Add(-emoteHolds)) < smashTogether {
				rm.lounge.SmashedAt = now.UnixMilli()
				smashed = true
			}
		}
	}
	rm.emoteSeq++
	rm.emotes[rider] = roomEmote{kind: act.Emote, to: act.To, seq: rm.emoteSeq, until: now.Add(emoteHolds)}
	return smashed
}

// roomStateOf is the tick's part of a rider: their seat and any emote still
// showing. The caller holds rm.mu.
func (rm *channelState) roomStateOf(rider *protocol.Rider, now time.Time) {
	rider.Seat = rm.seats[rider.ID]
	emote, ok := rm.emotes[rider.ID]
	if !ok {
		return
	}
	if !now.Before(emote.until) {
		delete(rm.emotes, rider.ID)
		return
	}
	rider.Emote, rider.EmoteTo, rider.EmoteSeq = emote.kind, emote.to, emote.seq
}

// restoreLounge puts back the room as it was left, unless a rider got there
// first: their flip is newer than anything stored.
func (rm *channelState) restoreLounge(state protocol.LoungeState) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if rm.lounge == (protocol.LoungeState{}) {
		rm.lounge = state
	}
}

// keptLounge is the room as it should outlive the channel. The radio's shift
// stays out: it is measured against this channel's clock and means nothing to
// the next one.
func (rm *channelState) keptLounge() protocol.LoungeState {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	kept := rm.lounge
	kept.RadioShiftMs = 0
	return kept
}

// setLounge stores what the scene should show. Rain is the default and so the
// zero value; a weather, style or mood outside its closed set leaves that as
// it was, and house radio's shift never goes back.
func (rm *channelState) setLounge(want protocol.LoungeState) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	rm.setLoungeLocked(want)
}

// setLoungeLocked is setLounge for a caller that holds rm.mu.
func (rm *channelState) setLoungeLocked(want protocol.LoungeState) {
	if !slices.Contains(protocol.LoungeWeathers, want.Weather) {
		want.Weather = rm.lounge.Weather
	}
	if want.Weather == "rain" {
		want.Weather = ""
	}
	if want.RadioStyle != "" && !slices.Contains(protocol.LoungeRadioStyles, want.RadioStyle) {
		want.RadioStyle = rm.lounge.RadioStyle
	}
	if want.Mood != "" && !slices.Contains(protocol.LoungeMoods, want.Mood) {
		want.Mood = rm.lounge.Mood
	}
	want.RadioShiftMs = max(want.RadioShiftMs, rm.lounge.RadioShiftMs)
	want.Advent = max(want.Advent, rm.lounge.Advent)
	want.SmashedAt = rm.lounge.SmashedAt
	// A pet is one more than the last, whatever the client counted: a lamp
	// flip carrying an old count cannot take it back, nor one message add ten.
	pets := rm.lounge.Pets
	if want.Pets > pets {
		pets++
	}
	want.Pets = pets
	rm.lounge = want
}

// loungeLocked is the tick's copy: nothing while the scene is as it opens.
func (rm *channelState) loungeLocked() *protocol.LoungeState {
	if rm.lounge == (protocol.LoungeState{}) {
		return nil
	}
	return new(rm.lounge)
}
