package hub

import (
	"context"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// awaitLounge reads ticks until the lounge on one satisfies want.
func awaitLounge(t *testing.T, conn *websocket.Conn, what string, want func(*protocol.LoungeState) bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
		var msg protocol.ServerMessage
		err := wsjson.Read(ctx, conn, &msg)
		cancel()
		if err != nil {
			t.Fatalf("read while waiting for %s: %v", what, err)
		}
		if msg.Tick != nil && want(msg.Tick.Lounge) {
			return
		}
	}
	t.Fatalf("the lounge never showed %s", what)
}

func sendLounge(t *testing.T, conn *websocket.Conn, state protocol.LoungeState) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	if err := wsjson.Write(ctx, conn, protocol.ClientMessage{Lounge: &state}); err != nil {
		t.Fatalf("send lounge %+v: %v", state, err)
	}
}

// One rider flips the lamp and the weather, and everyone in the channel sees
// the same room.
func TestLoungeReachesTheChannel(t *testing.T) {
	_, url := awayServer(t)
	watcher := dial(t, url, "coach:owner")
	flipping := dial(t, url, "kim:member")

	sendLounge(t, flipping, protocol.LoungeState{LampOff: true, Weather: "snow"})
	awaitLounge(t, watcher, "the lamp off in snow", func(l *protocol.LoungeState) bool {
		return l != nil && l.LampOff && l.Weather == "snow"
	})
}

func TestSetLounge(t *testing.T) {
	cases := []struct {
		name string
		was  protocol.LoungeState
		want protocol.LoungeState
		got  *protocol.LoungeState
	}{
		{"a known weather", protocol.LoungeState{}, protocol.LoungeState{Weather: "clear"}, &protocol.LoungeState{Weather: "clear"}},
		{"an unknown weather keeps the window", protocol.LoungeState{Weather: "snow"}, protocol.LoungeState{LampOff: true, Weather: "hail"}, &protocol.LoungeState{LampOff: true, Weather: "snow"}},
		{"rain is the default and sends nothing", protocol.LoungeState{Weather: "snow"}, protocol.LoungeState{Weather: "rain"}, nil},
		{"the lamp back on in rain sends nothing", protocol.LoungeState{LampOff: true}, protocol.LoungeState{}, nil},
		{"a pet counts one", protocol.LoungeState{Pets: 4}, protocol.LoungeState{Pets: 5}, &protocol.LoungeState{Pets: 5}},
		{"a wound-on count still counts one", protocol.LoungeState{Pets: 4}, protocol.LoungeState{Pets: 900}, &protocol.LoungeState{Pets: 5}},
		{"a lamp flip with an old count keeps the pets", protocol.LoungeState{Pets: 4}, protocol.LoungeState{LampOff: true}, &protocol.LoungeState{LampOff: true, Pets: 4}},
		{"a known style", protocol.LoungeState{}, protocol.LoungeState{RadioStyle: "chip"}, &protocol.LoungeState{RadioStyle: "chip"}},
		{"an unknown style keeps the radio", protocol.LoungeState{RadioStyle: "ambient"}, protocol.LoungeState{RadioStyle: "polka"}, &protocol.LoungeState{RadioStyle: "ambient"}},
		{"the mix is a style", protocol.LoungeState{}, protocol.LoungeState{RadioStyle: "mix"}, &protocol.LoungeState{RadioStyle: "mix"}},
		{"back to records sends nothing", protocol.LoungeState{RadioStyle: "lofi"}, protocol.LoungeState{}, nil},
		{"a skip moves the radio on", protocol.LoungeState{RadioShiftMs: 4000}, protocol.LoungeState{RadioShiftMs: 90000}, &protocol.LoungeState{RadioShiftMs: 90000}},
		{"a flip with an old shift keeps the skip", protocol.LoungeState{RadioShiftMs: 90000}, protocol.LoungeState{LampOff: true, RadioShiftMs: 4000}, &protocol.LoungeState{LampOff: true, RadioShiftMs: 90000}},
		{"the stove lit", protocol.LoungeState{}, protocol.LoungeState{Fire: true}, &protocol.LoungeState{Fire: true}},
		{"a known mood", protocol.LoungeState{}, protocol.LoungeState{Mood: "snow", Weather: "snow", Fire: true}, &protocol.LoungeState{Mood: "snow", Weather: "snow", Fire: true}},
		{"an unknown mood keeps the mood", protocol.LoungeState{Mood: "sunny"}, protocol.LoungeState{Mood: "disco"}, &protocol.LoungeState{Mood: "sunny"}},
		{"a manual flip clears the mood", protocol.LoungeState{Mood: "sunny", LampOff: true}, protocol.LoungeState{}, nil},
		{"a door opens", protocol.LoungeState{}, protocol.LoungeState{Advent: "2026-12-04"}, &protocol.LoungeState{Advent: "2026-12-04"}},
		{"a flip with an old door keeps today's open", protocol.LoungeState{Advent: "2026-12-04"}, protocol.LoungeState{Advent: "2026-12-01", LampOff: true}, &protocol.LoungeState{Advent: "2026-12-04", LampOff: true}},
		{"a client cannot smash the marmite", protocol.LoungeState{}, protocol.LoungeState{SmashedAt: 99}, nil},
		{"a flip keeps the marmite smashed", protocol.LoungeState{SmashedAt: 99}, protocol.LoungeState{LampOff: true}, &protocol.LoungeState{LampOff: true, SmashedAt: 99}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rm := &channelState{lounge: tc.was}
			rm.setLounge(tc.want)
			got := rm.loungeLocked()
			if (got == nil) != (tc.got == nil) || (got != nil && *got != *tc.got) {
				t.Errorf("lounge = %+v, want %+v", got, tc.got)
			}
		})
	}
}

// House radio queues like a track: it plays an empty deck at once, holds it
// until a skip, and leaves no line in the play log or the just-played list.
func TestHouseRadioQueuesLikeATrack(t *testing.T) {
	j := newJukebox()
	if !accepted(j, protocol.JukeboxCommand{Action: "add", Radio: true, Title: "anything"}, "r-jan", "jan", jat(0)) {
		t.Fatal("house radio refused")
	}
	s := j.snapshot()
	if s.Current == nil || !s.Current.Radio || s.Current.Title != protocol.HouseRadioTitle || !s.Playing {
		t.Fatalf("house radio did not take the empty deck: %+v", s.Current)
	}
	add(j, "dQw4w9WgXcQ", jat(1))
	if !accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(2)) {
		t.Fatal("skip refused")
	}
	s = j.snapshot()
	if s.Current == nil || s.Current.VideoID != "dQw4w9WgXcQ" {
		t.Fatalf("skip did not move past house radio: %+v", s.Current)
	}
	if j.event != nil {
		t.Errorf("house radio reached the play log: %+v", j.event)
	}
	for _, played := range s.History {
		if played.Radio {
			t.Errorf("house radio in just played: %+v", played)
		}
	}
}

// The jukebox and the lounge's Radio panel both switch house radio on, and a
// style pick does too: a second "add" while it plays or waits is no change.
func TestHouseRadioIsQueuedOnce(t *testing.T) {
	radio := protocol.JukeboxCommand{Action: "add", Radio: true}
	j := newJukebox()
	add(j, "dQw4w9WgXcQ", jat(0))
	if !accepted(j, radio, "r-jan", "jan", jat(1)) {
		t.Fatal("house radio refused behind a song")
	}
	if accepted(j, radio, "r-ida", "ida", jat(2)) {
		t.Error("a second house radio was queued while one waits")
	}
	if got := len(j.snapshot().Queue); got != 1 {
		t.Fatalf("queue holds %d entries, want the one house radio", got)
	}
	accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(3))
	if accepted(j, radio, "r-ida", "ida", jat(4)) {
		t.Error("a second house radio was queued while one plays")
	}
	// Off the deck, it can go on again.
	accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(5))
	if !accepted(j, radio, "r-ida", "ida", jat(6)) {
		t.Error("house radio refused on an empty deck")
	}
}

// A song queued while house radio plays takes the deck when the record ends
// (a client's "ended") or on a skip, and house radio comes back when the
// queue is through (#4708).
func TestHouseRadioGivesWayAndReturns(t *testing.T) {
	radio := protocol.JukeboxCommand{Action: "add", Radio: true}
	ended := func(j *jukebox) protocol.JukeboxCommand {
		return protocol.JukeboxCommand{Action: "ended", AnchorMs: j.snapshot().AnchorMs}
	}
	j := newJukebox()
	accepted(j, radio, "r-jan", "jan", jat(0))
	if accepted(j, ended(j), "", "", jat(1)) {
		t.Fatal("a record's end moved house radio off an empty queue")
	}
	add(j, "dQw4w9WgXcQ", jat(2))
	if s := j.snapshot(); s.Current == nil || !s.Current.Radio {
		t.Fatalf("the song did not wait for the record to end: %+v", s.Current)
	}
	if !accepted(j, ended(j), "", "", jat(3)) {
		t.Fatal("the record's end was refused with a song waiting")
	}
	s := j.snapshot()
	if s.Current == nil || s.Current.VideoID != "dQw4w9WgXcQ" {
		t.Fatalf("the song did not take the deck: %+v", s.Current)
	}
	if len(s.Queue) != 1 || !s.Queue[0].Radio {
		t.Fatalf("house radio does not wait behind the song: %+v", s.Queue)
	}
	if j.event != nil || j.finished != nil {
		t.Errorf("house radio earned a play-log line or a credit: %+v %+v", j.event, j.finished)
	}
	// A song queued later still comes before house radio.
	add(j, "abcdefghijk", jat(4))
	if s = j.snapshot(); len(s.Queue) != 2 || s.Queue[0].VideoID != "abcdefghijk" || !s.Queue[1].Radio {
		t.Fatalf("a later song went behind house radio: %+v", s.Queue)
	}
	accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(5))
	accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(6))
	if s = j.snapshot(); s.Current == nil || !s.Current.Radio || !s.Playing || len(s.Queue) != 0 {
		t.Fatalf("house radio did not come back after the queue: %+v %+v", s.Current, s.Queue)
	}
	// A skip with a song waiting plays it and keeps house radio for after.
	add(j, "dQw4w9WgXcQ", jat(7))
	accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(8))
	if s = j.snapshot(); s.Current.VideoID != "dQw4w9WgXcQ" || len(s.Queue) != 1 || !s.Queue[0].Radio {
		t.Fatalf("a skip did not step house radio aside: %+v %+v", s.Current, s.Queue)
	}
}

// "radioOff" takes house radio off wherever it is, and the deck moves on.
func TestRadioOff(t *testing.T) {
	radio := protocol.JukeboxCommand{Action: "add", Radio: true}
	off := protocol.JukeboxCommand{Action: "radioOff"}
	j := newJukebox()
	if accepted(j, off, "r-jan", "jan", jat(0)) {
		t.Error("radioOff changed a deck without house radio")
	}
	add(j, "dQw4w9WgXcQ", jat(1))
	accepted(j, radio, "r-jan", "jan", jat(2))
	accepted(j, off, "r-jan", "jan", jat(3))
	if s := j.snapshot(); len(s.Queue) != 0 || s.Current == nil || s.Current.Radio {
		t.Fatalf("queued house radio survived: %+v %+v", s.Current, s.Queue)
	}
	j = newJukebox()
	accepted(j, radio, "r-jan", "jan", jat(0))
	add(j, "dQw4w9WgXcQ", jat(1))
	accepted(j, off, "r-jan", "jan", jat(2))
	if s := j.snapshot(); s.Current == nil || s.Current.VideoID != "dQw4w9WgXcQ" || len(s.Queue) != 0 {
		t.Fatalf("the deck did not move on to the song: %+v %+v", s.Current, s.Queue)
	}
	accepted(j, radio, "r-jan", "jan", jat(3))
	accepted(j, protocol.JukeboxCommand{Action: "skip"}, "r-jan", "jan", jat(4))
	accepted(j, off, "r-jan", "jan", jat(5))
	if s := j.snapshot(); s.Current != nil || s.Playing {
		t.Fatalf("house radio alone on the deck did not stop: %+v", s.Current)
	}
}

// fakeLoungeKeeper is the channel row the keeper would hold.
type fakeLoungeKeeper struct {
	mu    sync.Mutex
	saved *protocol.LoungeState
	load  protocol.LoungeState
}

func (k *fakeLoungeKeeper) Load(string) (protocol.LoungeState, bool) { return k.load, true }

func (k *fakeLoungeKeeper) Save(_ string, state protocol.LoungeState) {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.saved = &state
}

func TestLoungeLeavesItsRadioShiftBehind(t *testing.T) {
	rm := newChannelState("c")
	rm.setLounge(protocol.LoungeState{LampOff: true, RadioShiftMs: 9000})
	kept := rm.keptLounge()
	if !kept.LampOff || kept.RadioShiftMs != 0 {
		t.Fatalf("kept %+v, want the lamp off and no shift", kept)
	}
}

func TestLoungeRestoresOnlyAnUntouchedRoom(t *testing.T) {
	rm := newChannelState("c")
	rm.restoreLounge(protocol.LoungeState{Weather: "snow", Fire: true})
	if rm.lounge.Weather != "snow" || !rm.lounge.Fire {
		t.Fatalf("restored %+v", rm.lounge)
	}
	flipped := newChannelState("c")
	flipped.setLounge(protocol.LoungeState{LampOff: true})
	flipped.restoreLounge(protocol.LoungeState{Weather: "snow"})
	if flipped.lounge.Weather == "snow" {
		t.Fatalf("a stored room overwrote a rider's flip: %+v", flipped.lounge)
	}
}

// A flip goes to the keeper, so the room is there on the next call.
func TestLoungeFlipReachesTheKeeper(t *testing.T) {
	h, url := awayServer(t)
	keeper := &fakeLoungeKeeper{}
	h.SetLoungeKeeper(keeper)
	flipping := dial(t, url, "kim:member")
	sendLounge(t, flipping, protocol.LoungeState{LampOff: true})
	awaitLounge(t, flipping, "the lamp off", func(l *protocol.LoungeState) bool { return l != nil && l.LampOff })
	keeper.mu.Lock()
	defer keeper.mu.Unlock()
	if keeper.saved == nil || !keeper.saved.LampOff {
		t.Fatalf("the keeper holds %+v", keeper.saved)
	}
}

// Two riders flip different things in the same tick: both land.
// A whole state from each would have kept only the second.
func TestTwoLoungeOpsInOneTickBothLand(t *testing.T) {
	rm := newChannelState("c")
	off, snow := true, "snow"
	rm.applyLounge(protocol.LoungeOp{LampOff: &off})
	rm.applyLounge(protocol.LoungeOp{Weather: &snow})
	rm.applyLounge(protocol.LoungeOp{Pet: true})
	got := rm.loungeLocked()
	if got == nil || !got.LampOff || got.Weather != "snow" || got.Pets != 1 {
		t.Fatalf("lounge = %+v, want the lamp off, snow and one pet", got)
	}
}

func TestLoungeOpKeepsWhatItDoesNotName(t *testing.T) {
	rm := newChannelState("c")
	rm.setLounge(protocol.LoungeState{Fire: true, RadioStyle: "chip", RadioShiftMs: 9000, Mood: "snow", Weather: "snow"})
	back, rain, polka, old := "", "", "polka", int64(10)
	rm.applyLounge(protocol.LoungeOp{Mood: &back, Weather: &rain, RadioStyle: &polka, RadioShiftMs: &old})
	got := rm.loungeLocked()
	want := protocol.LoungeState{Fire: true, RadioStyle: "chip", RadioShiftMs: 9000}
	if got == nil || *got != want {
		t.Fatalf("lounge = %+v, want %+v", got, want)
	}
}

// Over the socket: two riders' ops a few milliseconds apart, and the tick
// shows both.
func TestLoungeOpsFromTwoRidersReachTheChannel(t *testing.T) {
	_, url := awayServer(t)
	watcher := dial(t, url, "coach:owner")
	kim := dial(t, url, "kim:member")
	ana := dial(t, url, "ana:member")
	off, clear := true, "clear"
	for _, sent := range []struct {
		conn *websocket.Conn
		op   protocol.LoungeOp
	}{{kim, protocol.LoungeOp{LampOff: &off}}, {ana, protocol.LoungeOp{Weather: &clear}}} {
		ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
		if err := wsjson.Write(ctx, sent.conn, protocol.ClientMessage{Room: &protocol.RoomAct{Lounge: &sent.op}}); err != nil {
			t.Fatalf("send %+v: %v", sent.op, err)
		}
		cancel()
	}
	awaitLounge(t, watcher, "the lamp off in clear skies", func(l *protocol.LoungeState) bool {
		return l != nil && l.LampOff && l.Weather == "clear"
	})
}

func TestSetRoom(t *testing.T) {
	rm := newChannelState("c")
	now := time.Unix(1000, 0)
	seat := func(n int) *int { return &n }
	rm.setRoom("kim", protocol.RoomAct{Seat: seat(7)}, now)
	if rm.seats["kim"] != 7 {
		t.Fatalf("seat %d, want 7", rm.seats["kim"])
	}
	rm.setRoom("kim", protocol.RoomAct{Seat: seat(protocol.MaxRoomSeat + 1)}, now)
	if _, seated := rm.seats["kim"]; seated {
		t.Fatal("a seat past the last kept its rider there")
	}
	rm.setRoom("kim", protocol.RoomAct{Seat: seat(2)}, now)
	rm.setRoom("kim", protocol.RoomAct{Emote: "juggle"}, now)
	if len(rm.emotes) != 0 {
		t.Fatalf("an unknown emote stayed: %+v", rm.emotes)
	}
	rm.setRoom("kim", protocol.RoomAct{Emote: "heart", To: "ana"}, now)

	r := protocol.Rider{ID: "kim"}
	rm.roomStateOf(&r, now.Add(time.Second))
	if r.Seat != 2 || r.Emote != "heart" || r.EmoteTo != "ana" || r.EmoteSeq != 1 {
		t.Fatalf("roster shows %+v", r)
	}
	r = protocol.Rider{ID: "kim"}
	rm.roomStateOf(&r, now.Add(emoteHolds))
	if r.Emote != "" || r.Seat != 2 {
		t.Fatalf("an emote outlived its hold: %+v", r)
	}
}

// A reload is a leave and a join inside the grace window: the rider keeps
// their seat. Gone past it, the seat is free.
func TestASeatOutlivesAReloadButNotADeparture(t *testing.T) {
	now := pat(0)
	rm := presenceRoom(&now)
	seat := 6
	kim := socket("r-kim", "Kim")
	rm.join(kim)
	rm.setRoom("r-kim", protocol.RoomAct{Seat: &seat}, now)

	rm.leave(kim)
	now = pat(3)
	rm.join(socket("r-kim", "Kim"))
	rm.mu.Lock()
	rm.sayDepartedLocked(pat(int(presenceGrace.Seconds()) * 2))
	rm.mu.Unlock()
	if rm.seats["r-kim"] != seat {
		t.Fatalf("seat after a reload = %d, want %d", rm.seats["r-kim"], seat)
	}

	for c := range rm.clients {
		rm.leave(c)
	}
	rm.mu.Lock()
	rm.sayDepartedLocked(now.Add(presenceGrace + time.Second))
	rm.mu.Unlock()
	if _, seated := rm.seats["r-kim"]; seated {
		t.Fatal("a rider gone past the grace window kept their seat")
	}
}

func TestTwoRidersSmashTheMarmite(t *testing.T) {
	rm := newChannelState("c")
	now := time.Unix(1000, 0)
	smash := protocol.RoomAct{Emote: "smash"}
	if rm.setRoom("kim", smash, now) || rm.setRoom("kim", smash, now.Add(time.Second)) {
		t.Fatal("one rider alone smashed it")
	}
	if rm.setRoom("ana", smash, now.Add(5*time.Second)) {
		t.Fatal("a smash four seconds after the other's broke it")
	}
	if !rm.setRoom("kim", smash, now.Add(7*time.Second)) {
		t.Fatal("two smashes two seconds apart did not break it")
	}
	if got := rm.loungeLocked(); got == nil || got.SmashedAt != now.Add(7*time.Second).UnixMilli() {
		t.Fatalf("lounge = %+v, want it smashed at the second smash", got)
	}
}

func TestNoDoorOpensBeforeItsDay(t *testing.T) {
	h, rm := New(slog.New(slog.DiscardHandler), fakeAccess{}, nil), newChannelState("c")
	h.now = func() time.Time { return time.Date(2026, 12, 4, 9, 0, 0, 0, time.UTC) }
	door := func(date string) *protocol.LoungeOp { return &protocol.LoungeOp{Advent: &date} }
	h.room(rm, protocol.Rider{ID: "kim"}, protocol.RoomAct{Lounge: door("2026-12-24")})
	h.lounge(rm, protocol.Rider{ID: "eva"}, protocol.LoungeState{Advent: "2026-12-24"})
	if got := rm.loungeLocked(); got != nil && got.Advent != "" {
		t.Fatalf("lounge = %+v, want door 24 shut on the 4th", got)
	}
	h.room(rm, protocol.Rider{ID: "ana"}, protocol.RoomAct{Lounge: door("2026-12-04")})
	if got := rm.loungeLocked(); got == nil || got.Advent != "2026-12-04" {
		t.Fatalf("lounge = %+v, want today's door open", got)
	}
}
