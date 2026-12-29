package hub

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket/wsjson"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// An hour ridden offline comes back as one frame, and a longer one as more of
// them a second apart ($lib/channel/replay). Nothing answers a replay, so a
// frame the socket cannot carry or the hub turns away is riding lost without
// a word: this sends the largest one there is over a real socket.
func TestAnHourRiddenOfflineArrivesInOneFrame(t *testing.T) {
	h := New(slog.New(slog.DiscardHandler), fakeAccess{}, nil)
	var clock atomic.Int64
	clock.Store(time.Date(2026, 12, 28, 18, 0, 0, 0, time.UTC).UnixNano())
	h.now = func() time.Time { return time.Unix(0, clock.Load()) } // before any room exists
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ws/channels/{id}", sessionDoor(h))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	ana := dial(t, "ws"+strings.TrimPrefix(srv.URL, "http")+"/ws/channels/velvet", "ana:member")

	// Every field a replayed row carries, each as wide as it gets.
	replay := func(first, n int) {
		t.Helper()
		rows := make([]protocol.RiderMetrics, n)
		for i := range rows {
			rows[i] = protocol.RiderMetrics{
				Watts: protocol.MaxWatts, HR: protocol.MaxHeartRate, Cadence: protocol.MaxCadence,
				Seq: first + i, Clock: first + i, Bias: 0.95, Released: true,
			}
		}
		if err := wsjson.Write(t.Context(), ana, protocol.ClientMessage{Backfill: &protocol.Backfill{Samples: rows}}); err != nil {
			t.Fatalf("send %d rows: %v", n, err)
		}
	}
	record := func() (n, last int) {
		h.mu.Lock()
		rm := h.states["velvet"]
		h.mu.Unlock()
		if rm == nil {
			return 0, 0
		}
		rm.mu.Lock()
		defer rm.mu.Unlock()
		rec, ok := rm.record.byRider["ana"]
		if !ok {
			return 0, 0
		}
		rows := rec.inOrder()
		return len(rows), rows[len(rows)-1].Seq
	}
	// A cheer sent behind a frame proves the hub is done with it, and that the
	// socket outlived it. The clock moves on only then.
	handled := func() {
		t.Helper()
		if err := wsjson.Write(t.Context(), ana, protocol.ClientMessage{Cheer: &protocol.Cheer{Emoji: "🔥"}}); err != nil {
			t.Fatalf("send a cheer: %v", err)
		}
		for range 5 {
			tick := readTick(t, ana)
			if m, ok := tick.Riders["ana"]; ok {
				t.Fatalf("a replayed second reached the live tile: %+v", m)
			}
			if len(tick.Cheers) > 0 {
				clock.Add(int64(time.Second))
				return
			}
		}
		t.Fatal("the hub stopped answering after the replay")
	}

	const hour, first = protocol.MaxBackfillBatch, 100_000
	replay(first, hour)
	eventually(t, "the hour in the record", func() bool { n, _ := record(); return n == hour })
	// A second frame inside the second is dropped, which is why the client
	// waits; a second later it lands.
	replay(first+hour, 10)
	handled()
	if n, _ := record(); n != hour {
		t.Fatalf("a frame inside the same second left %d rows, want %d", n, hour)
	}
	replay(first+hour, 10)
	handled()
	if n, last := record(); n != hour+10 || last != first+hour+9 {
		t.Fatalf("a frame a second later left %d rows up to %d, want %d up to %d", n, last, hour+10, first+hour+9)
	}
	// Longer than the two sides agreed on: cut to its first hour, never read
	// whole and never refused whole.
	replay(first+2*hour, hour+50)
	handled()
	if n, last := record(); n != 2*hour+10 || last != first+3*hour-1 {
		t.Fatalf("an overlong frame left %d rows up to %d, want %d up to %d", n, last, 2*hour+10, first+3*hour-1)
	}
}

// One fire a second per rider, and a stop that never waits for it (#1321):
// a rider who hit the wrong clip can always take it back.
func TestASoundboardStopSkipsTheCooldown(t *testing.T) {
	const horn, bell = "3f2504e0-4f89-11d3-9a0c-0305e82c3301", "3f2504e0-4f89-11d3-9a0c-0305e82c3302"
	h := New(slog.New(slog.DiscardHandler), fakeAccess{}, nil)
	now := time.Date(2026, 12, 28, 18, 0, 0, 0, time.UTC)
	h.now = func() time.Time { return now }
	rm := newChannelState("velvet")
	rm.now = h.now
	fire := func(rider, clip string) {
		h.handleMessage(sock(rider), rm, "velvet", protocol.Rider{ID: rider, Name: rider},
			protocol.ClientMessage{Board: &protocol.Board{ClipID: clip, FromID: "somebody else"}})
	}
	fire("ana", horn)
	fire("ana", bell) // inside the second
	fire("ana", "https://example.test/a.mp3")
	fire("ana", "") // the stop
	fire("ben", bell)
	now = now.Add(time.Second)
	fire("ana", bell)

	want := []protocol.Board{
		{ClipID: horn, FromID: "ana", From: "ana"}, {FromID: "ana", From: "ana"},
		{ClipID: bell, FromID: "ben", From: "ben"}, {ClipID: bell, FromID: "ana", From: "ana"},
	}
	if len(rm.board) != len(want) {
		t.Fatalf("the board carries %+v, want %+v", rm.board, want)
	}
	for i, b := range want {
		if rm.board[i] != b {
			t.Errorf("fire %d is %+v, want %+v", i, rm.board[i], b)
		}
	}
}
