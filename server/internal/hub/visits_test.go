package hub

import (
	"log/slog"
	"testing"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// settle runs the room's departure check at now, as its tick would.
func settle(rm *channelState, now time.Time) {
	rm.mu.Lock()
	rm.sayDepartedLocked(now)
	rm.mu.Unlock()
}

// Since when someone has been in a channel is their arrival, and a flap or a
// second screen does not move it. A departure keeps both ends; coming back
// takes the rider off the list of who left and starts a new stay.
func TestAStayStartsAtTheArrivalAndEndsAtTheDeparture(t *testing.T) {
	now := pat(0)
	rm := presenceRoom(&now)
	rm.visits = newVisits()
	kim := socket("r-kim", "Kim")
	sinceOf := func() int64 {
		since, _ := rm.visits.of(rm.channel, []string{"r-kim"}, now)
		return since[0]
	}

	rm.join(kim)
	rm.leave(kim)
	now = pat(5)
	rm.join(socket("r-kim", "Kim")) // a flap inside the grace
	rm.join(socket("r-kim", "Kim")) // and a phone
	settle(rm, pat(40))
	if got := sinceOf(); got != pat(0).UnixMilli() {
		t.Fatalf("since %v after a flap and a second screen, want the arrival at %v", got, pat(0).UnixMilli())
	}

	for c := range rm.clients {
		rm.leave(c)
	}
	now = pat(50)
	settle(rm, pat(50+int(presenceGrace.Seconds())+1))
	_, left := rm.visits.of(rm.channel, nil, now)
	want := protocol.Departure{ID: "r-kim", Name: "Kim", Joined: pat(0).UnixMilli(), Left: pat(50 + int(presenceGrace.Seconds()) + 1).UnixMilli()}
	if len(left) != 1 || left[0] != want {
		t.Fatalf("left %+v, want %+v", left, want)
	}

	now = pat(59)
	rm.join(socket("r-kim", "Kim"))
	if _, left := rm.visits.of(rm.channel, nil, now); len(left) != 0 {
		t.Fatalf("back in, still on the list of who left: %+v", left)
	}
	if got := sinceOf(); got != pat(59).UnixMilli() {
		t.Fatalf("a new stay starts at %v, want %v", got, pat(59).UnixMilli())
	}
}

// Who left is a day deep and visitCap long, newest first, one line a rider.
func TestWhoLeftIsADayDeepAndOneLineARider(t *testing.T) {
	v := newVisits()
	at := pat(0)
	leave := func(id string, when time.Time) {
		v.arrive("velvet", id, when.Add(-time.Minute))
		v.depart("velvet", protocol.Rider{ID: id, Name: id}, when)
	}
	leave("ana", at)
	leave("ben", at.Add(time.Hour))
	leave("ana", at.Add(2*time.Hour))

	_, left := v.of("velvet", nil, at.Add(3*time.Hour))
	if len(left) != 2 || left[0].ID != "ana" || left[1].ID != "ben" {
		t.Fatalf("left %+v, want ana then ben, once each", left)
	}
	_, left = v.of("velvet", nil, at.Add(visitMemory+90*time.Minute))
	if len(left) != 1 || left[0].ID != "ana" {
		t.Fatalf("a day on, left %+v, want only ana's later leave", left)
	}

	for i := range visitCap + 5 {
		leave(string(rune('a'+i%26))+string(rune('0'+i/26)), at.Add(time.Duration(i)*time.Second))
	}
	if _, left = v.of("velvet", nil, at.Add(time.Hour)); len(left) != visitCap {
		t.Fatalf("%d lines, want the cap of %d", len(left), visitCap)
	}
}

// The sidebar asks the hub about a channel whose room was swept: who left
// is still there, and nobody is in it.
func TestAnEmptyChannelStillSaysWhoWasHere(t *testing.T) {
	h := New(slog.New(slog.DiscardHandler), fakeAccess{}, nil)
	now := pat(0)
	h.now = func() time.Time { return now }
	h.visits.arrive("velvet", "r-kim", pat(0))
	h.visits.depart("velvet", protocol.Rider{ID: "r-kim", Name: "Kim"}, pat(30))

	p := h.Presence("velvet")
	if len(p.RiderIDs) != 0 || len(p.Left) != 1 || p.Left[0].Name != "Kim" {
		t.Fatalf("presence %+v, want nobody in and Kim on the list of who left", p)
	}
}
