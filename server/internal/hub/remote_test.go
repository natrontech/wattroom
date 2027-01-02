package hub

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// remoteRig is a rider with the trainer on a desktop, a phone beside it, and
// a second rider's tab that must never hear either.
type remoteRig struct {
	h                   *Hub
	rm                  *channelState
	desktop, phone, you *client
}

func newRemoteRig(t *testing.T) remoteRig {
	t.Helper()
	h := New(nil, nil, nil)
	rm := newChannelState("test")
	mk := func(rider, tab string) *client {
		c := &client{rider: protocol.Rider{ID: rider}, tab: tab, out: make(chan []byte, 8)}
		rm.join(c)
		return c
	}
	r := remoteRig{h: h, rm: rm, desktop: mk("jan", "desk"), phone: mk("jan", "phone"), you: mk("sam", "other")}
	rm.claimSensors(r.desktop, protocol.SensorClaim{Held: []string{"trainer"}, Tab: "desk"})
	return r
}

func heard(c *client) *protocol.ServerMessage {
	select {
	case frame := <-c.out:
		var msg protocol.ServerMessage
		if json.Unmarshal(frame, &msg) != nil {
			return nil
		}
		return &msg
	default:
		return nil
	}
}

func TestRemoteReachesOnlyTheHoldingTab(t *testing.T) {
	r := newRemoteRig(t)
	r.h.remote(r.phone, r.rm, r.phone.rider, protocol.RemoteCommand{Action: "harder"})
	if got := heard(r.desktop); got == nil || got.Remote == nil || got.Remote.Action != "harder" {
		t.Fatalf("the holding tab heard %+v, want the harder command", got)
	}
	for name, c := range map[string]*client{"sender": r.phone, "other rider": r.you} {
		if got := heard(c); got != nil {
			t.Errorf("%s heard %+v, want nothing", name, got)
		}
	}
}

func TestRemoteWithNoRideRunningIsAConflict(t *testing.T) {
	r := newRemoteRig(t)
	r.rm.claimSensors(r.desktop, protocol.SensorClaim{Tab: "desk"})
	r.h.remote(r.phone, r.rm, r.phone.rider, protocol.RemoteCommand{Action: "view-map"})
	if got := heard(r.phone); got == nil || got.Error == nil || got.Error.Code != "remote_conflict" {
		t.Fatalf("the phone heard %+v, want remote_conflict", got)
	}
}

func TestRemoteFloodIsRefused(t *testing.T) {
	r := newRemoteRig(t)
	tv := protocol.RemoteCommand{Action: "tv"}
	r.h.remote(r.phone, r.rm, r.phone.rider, tv)
	r.h.remote(r.phone, r.rm, r.phone.rider, tv)
	if got := heard(r.phone); got == nil || got.Error == nil || got.Error.Code != "remote_rate_limited" {
		t.Fatalf("a repeated tap answered %+v, want remote_rate_limited", got)
	}
}

// Taps on Easier and Harder arrive together over Wi-Fi: each is a gear the
// rider asked for, and only a flood past the shifter's queue is refused.
func TestRemoteShiftsThatArriveTogetherAllCount(t *testing.T) {
	r := newRemoteRig(t)
	at := time.Now()
	r.h.now = func() time.Time { return at }
	harder := protocol.RemoteCommand{Action: "harder"}
	for range 1 + bunched {
		r.h.remote(r.phone, r.rm, r.phone.rider, harder)
		if got := heard(r.desktop); got == nil || got.Remote == nil {
			t.Fatalf("a tap of the bunch never reached the riding screen: %+v", got)
		}
	}
	r.h.remote(r.phone, r.rm, r.phone.rider, harder)
	if got := heard(r.phone); got == nil || got.Error == nil || got.Error.Code != "remote_rate_limited" {
		t.Fatalf("a flood answered %+v, want remote_rate_limited", got)
	}
	// Each gap that passes lets one more through, never the whole bunch again.
	at = at.Add(remoteMinGap)
	r.h.remote(r.phone, r.rm, r.phone.rider, harder)
	r.h.remote(r.phone, r.rm, r.phone.rider, harder)
	if got := heard(r.desktop); got == nil || got.Remote == nil {
		t.Fatalf("a tap after the gap never reached the riding screen: %+v", got)
	}
	if got := heard(r.desktop); got != nil {
		t.Fatalf("a second tap inside the same gap passed: %+v", got)
	}
}

// The riding screen turned twice and its answers arrived together: the phone
// ends on the second, or it shows a view the screen left.
func TestTheLastOfTwoBunchedAnswersReachesThePhone(t *testing.T) {
	r := newRemoteRig(t)
	at := time.Now()
	r.h.now = func() time.Time { return at }
	for _, look := range []string{"3d", "flat"} {
		r.h.viewState(r.desktop, r.rm, r.desktop.rider, protocol.ViewState{Look: look})
	}
	heard(r.phone)
	if got := heard(r.phone); got == nil || got.View == nil || got.View.Look != "flat" {
		t.Fatalf("the phone's last word is %+v, want the flat view", got)
	}
}

func TestRemoteUnknownActionIsRefused(t *testing.T) {
	r := newRemoteRig(t)
	r.h.remote(r.phone, r.rm, r.phone.rider, protocol.RemoteCommand{Action: "reboot"})
	if got := heard(r.phone); got == nil || got.Error == nil || got.Error.Code != "remote_validation_error" {
		t.Fatalf("an unknown action answered %+v, want remote_validation_error", got)
	}
	if got := heard(r.desktop); got != nil {
		t.Errorf("the holder heard %+v for an unknown action", got)
	}
}

func TestGearStateReachesOnlyTheRidersOtherScreens(t *testing.T) {
	r := newRemoteRig(t)
	g := protocol.GearState{Label: "G3", AtEnd: true}
	r.h.gearState(r.desktop, r.rm, r.desktop.rider, g)
	if got := heard(r.phone); got == nil || got.Gear == nil || *got.Gear != g {
		t.Fatalf("the phone heard %+v, want %+v", got, g)
	}
	for name, c := range map[string]*client{"holder": r.desktop, "other rider": r.you} {
		if got := heard(c); got != nil {
			t.Errorf("%s heard %+v, want nothing", name, got)
		}
	}
}

func TestIdleHolderAnswersThePhoneWithAConflict(t *testing.T) {
	r := newRemoteRig(t)
	r.h.gearState(r.desktop, r.rm, r.desktop.rider, protocol.GearState{Idle: true})
	got := heard(r.phone)
	if got == nil || got.Error == nil || got.Error.Code != "remote_conflict" ||
		got.Error.Message != "Start riding to shift from here." || got.Gear != nil {
		t.Fatalf("the phone heard %+v, want remote_conflict saying to start riding", got)
	}
	for name, c := range map[string]*client{"holder": r.desktop, "other rider": r.you} {
		if got := heard(c); got != nil {
			t.Errorf("%s heard %+v, want nothing", name, got)
		}
	}
}

func TestPauseStateReachesOnlyTheRidersOtherScreens(t *testing.T) {
	r := newRemoteRig(t)
	p := protocol.PauseState{Pausable: true, Paused: true}
	r.h.pauseState(r.desktop, r.rm, r.desktop.rider, p)
	if got := heard(r.phone); got == nil || got.Pause == nil || *got.Pause != p {
		t.Fatalf("the phone heard %+v, want %+v", got, p)
	}
	for name, c := range map[string]*client{"holder": r.desktop, "other rider": r.you} {
		if got := heard(c); got != nil {
			t.Errorf("%s heard %+v, want nothing", name, got)
		}
	}
}

func TestPauseStateFromANonHolderIsDropped(t *testing.T) {
	r := newRemoteRig(t)
	r.h.pauseState(r.phone, r.rm, r.phone.rider, protocol.PauseState{Pausable: true})
	if got := heard(r.desktop); got != nil {
		t.Errorf("the holder heard %+v from a screen that does not hold the trainer", got)
	}
}

func TestGearStateFromANonHolderIsDropped(t *testing.T) {
	r := newRemoteRig(t)
	r.h.gearState(r.phone, r.rm, r.phone.rider, protocol.GearState{Label: "G9"})
	if got := heard(r.desktop); got != nil {
		t.Errorf("the holder heard %+v from a screen that does not hold the trainer", got)
	}
}

func TestANonHolderNeverCostsTheHolderItsAnswer(t *testing.T) {
	for kind, send := range map[string]func(remoteRig, *client){
		"gear": func(r remoteRig, c *client) { r.h.gearState(c, r.rm, c.rider, protocol.GearState{Label: "G9"}) },
		"pause": func(r remoteRig, c *client) {
			r.h.pauseState(c, r.rm, c.rider, protocol.PauseState{Pausable: true})
		},
		"view": func(r remoteRig, c *client) { r.h.viewState(c, r.rm, c.rider, protocol.ViewState{Look: "map"}) },
	} {
		t.Run(kind, func(t *testing.T) {
			r := newRemoteRig(t)
			at := time.Now()
			r.h.now = func() time.Time { return at }
			send(r, r.phone)
			send(r, r.desktop)
			if heard(r.phone) == nil {
				t.Fatal("the phone's own message used up the slot of the riding screen's answer")
			}
			for range bunched {
				send(r, r.desktop)
				if heard(r.phone) == nil {
					t.Fatal("an answer bunched behind the first was dropped")
				}
			}
			send(r, r.desktop)
			if got := heard(r.phone); got != nil {
				t.Errorf("a flood of answers in the same moment got through: %+v", got)
			}
		})
	}
}

func TestViewStateReachesOnlyTheRidersOtherScreens(t *testing.T) {
	for _, tc := range []struct {
		name  string
		from  func(remoteRig) *client
		view  protocol.ViewState
		phone bool
	}{
		{"the holder's view", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "map", World: true}, true},
		{"a look too long to render", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: strings.Repeat("x", protocol.MaxViewPage+1)}, false},
		{"the holder's camera and pictures", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "3d", World: true, Camera: "heli", Pictures: 2}, true},
		{"a camera too long to render", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "3d", Camera: strings.Repeat("x", protocol.MaxViewPage+1)}, false},
		{"a negative picture count", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "3d", Pictures: -1}, false},
		{"the now bar's offers, TV up and a flag", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "flat", TV: true, Flags: 1, Offers: []string{"view-3d", "view-flat", "flag", "tv", "end"}}, true},
		{"an offer outside the remote's set", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "flat", Offers: []string{"reboot"}}, false},
		{"an offer twice", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "flat", Offers: []string{"tv", "tv"}}, false},
		{"a negative flag count", func(r remoteRig) *client { return r.desktop }, protocol.ViewState{Look: "flat", Flags: -1}, false},
		{"a screen that does not hold the trainer", func(r remoteRig) *client { return r.phone }, protocol.ViewState{Look: "3d"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newRemoteRig(t)
			from := tc.from(r)
			r.h.viewState(from, r.rm, from.rider, tc.view)
			got := heard(r.phone)
			if tc.phone && (got == nil || got.View == nil || !reflect.DeepEqual(*got.View, tc.view)) {
				t.Fatalf("the phone heard %+v, want %+v", got, tc.view)
			}
			if !tc.phone && got != nil {
				t.Fatalf("the phone heard %+v, want nothing", got)
			}
			for name, c := range map[string]*client{"holder": r.desktop, "other rider": r.you} {
				if got := heard(c); got != nil {
					t.Errorf("%s heard %+v, want nothing", name, got)
				}
			}
		})
	}
}

func TestALateScreenIsToldWhatTheTrainerHolderHolds(t *testing.T) {
	r := newRemoteRig(t)
	late := &client{rider: protocol.Rider{ID: "jan"}, tab: "late", out: make(chan []byte, 8)}
	r.rm.join(late)
	r.h.handleMessage(late, r.rm, "test", late.rider, protocol.ClientMessage{Sensors: &protocol.SensorClaim{Tab: "late"}})
	r.rm.mu.Lock()
	got, queued := r.rm.pendingPairing[late]
	r.rm.mu.Unlock()
	if _, held := got.Elsewhere["trainer"]; !queued || !held {
		t.Fatalf("the late screen was queued %+v (queued %v), want the trainer held elsewhere", got, queued)
	}
}

// readUntil reads conn until a frame satisfies want, or nil once within passes.
func readUntil(t *testing.T, conn *websocket.Conn, within time.Duration, want func(protocol.ServerMessage) bool) *protocol.ServerMessage {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), within)
	defer cancel()
	for {
		var msg protocol.ServerMessage
		if err := wsjson.Read(ctx, conn, &msg); err != nil {
			return nil
		}
		if want(msg) {
			return &msg
		}
	}
}

// TestRemoteOverTheWire is Jan's ride (#4163) on real sockets: a desktop
// holding the trainer, the same rider's phone pressing Bias + and Flag, and
// a crewmate who must hear none of it.
func TestRemoteOverTheWire(t *testing.T) {
	h := New(slog.New(slog.DiscardHandler), fakeAccess{}, nil)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ws/channels/{id}", sessionDoor(h))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/channels/lounge"

	desk := dial(t, url, "jan:member")
	phone := dial(t, url, "jan:member")
	crewmate := dial(t, url, "sam:member")
	send := func(conn *websocket.Conn, msg protocol.ClientMessage) {
		t.Helper()
		if err := wsjson.Write(t.Context(), conn, msg); err != nil {
			t.Fatalf("write: %v", err)
		}
	}
	send(desk, protocol.ClientMessage{Sensors: &protocol.SensorClaim{Held: []string{"trainer"}, Tab: "desk", Device: "desktop"}})
	// The phone learns the desk holds the trainer: what draws its offer.
	send(phone, protocol.ClientMessage{Sensors: &protocol.SensorClaim{Tab: "phone", Device: "phone"}})
	if readUntil(t, phone, 5*time.Second, func(m protocol.ServerMessage) bool {
		return m.Pairing != nil && m.Pairing.Elsewhere["trainer"] != ""
	}) == nil {
		t.Fatal("the phone never heard that another of its rider's screens holds the trainer")
	}

	isRemote := func(action string) func(protocol.ServerMessage) bool {
		return func(m protocol.ServerMessage) bool { return m.Remote != nil && m.Remote.Action == action }
	}
	for _, action := range []string{"harder", "flag"} {
		send(phone, protocol.ClientMessage{Remote: &protocol.RemoteCommand{Action: action}})
		if readUntil(t, desk, 5*time.Second, isRemote(action)) == nil {
			t.Fatalf("the desk never heard %s from the phone", action)
		}
	}
	if got := readUntil(t, crewmate, 1500*time.Millisecond, func(m protocol.ServerMessage) bool {
		return m.Remote != nil
	}); got != nil {
		t.Errorf("a crewmate heard the phone's %+v", got.Remote)
	}
}
