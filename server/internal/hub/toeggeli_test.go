package hub

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

type tableWins struct {
	mu  sync.Mutex
	got []string
}

func (w *tableWins) Won(channel, rider string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.got = append(w.got, channel+"/"+rider)
}

func (w *tableWins) all() []string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return append([]string(nil), w.got...)
}

// readTable reads a socket's messages until want takes one.
func readTable(t *testing.T, conn *websocket.Conn, what string, want func(protocol.ServerMessage) bool) protocol.ServerMessage {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
	defer cancel()
	for {
		var msg protocol.ServerMessage
		if err := wsjson.Read(ctx, conn, &msg); err != nil {
			t.Fatalf("waiting for %s: %v", what, err)
		}
		if want(msg) {
			return msg
		}
	}
}

func say(t *testing.T, conn *websocket.Conn, cmd protocol.ToeggeliCommand) {
	t.Helper()
	if err := wsjson.Write(t.Context(), conn, protocol.ClientMessage{Toeggeli: &cmd}); err != nil {
		t.Fatalf("send %s: %v", cmd.Op, err)
	}
}

func tableHub(t *testing.T) (*Hub, string, *tableWins) {
	h := New(slog.New(slog.DiscardHandler), fakeAccess{}, nil)
	kept := &tableWins{}
	h.SetToeggeliKeeper(kept)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ws/channels/{id}", sessionDoor(h))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return h, "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/channels/velvet", kept
}

func TestToeggeliMatchIsWonAndKept(t *testing.T) {
	h, url, kept := tableHub(t)
	jan := dial(t, url, "jan:member")
	sven := dial(t, url, "sven:member")
	kai := dial(t, url, "kai:member")
	eventually(t, "three riders joined", func() bool { return h.Presence("velvet").Connected == 3 })

	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliChallenge, To: "sven"})
	invite := readTable(t, sven, "the challenge", func(m protocol.ServerMessage) bool { return m.Invite != nil }).Invite
	if invite.From != "jan" || invite.To != "sven" || invite.Gone {
		t.Fatalf("the challenge reads %+v", invite)
	}
	// Only the challenger can be accepted, and only by who was challenged.
	say(t, kai, protocol.ToeggeliCommand{Op: protocol.ToeggeliAccept, To: "jan"})
	if got := readTable(t, kai, "a refusal", func(m protocol.ServerMessage) bool { return m.Error != nil }); got.Error.Code != "invalid_request" {
		t.Fatalf("a stranger accepted: %+v", got.Error)
	}
	say(t, sven, protocol.ToeggeliCommand{Op: protocol.ToeggeliAccept, To: "jan"})

	// Everyone in the channel watches, a spectator too.
	match := readTable(t, kai, "the match", func(m protocol.ServerMessage) bool { return m.Toeggeli != nil }).Toeggeli
	if match.Left != "jan" || match.Right != "sven" || match.Phase != protocol.ToeggeliPlay {
		t.Fatalf("the match opened as %+v", match)
	}
	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliMove, Y: 0.9})
	readTable(t, kai, "jan's rods move", func(m protocol.ServerMessage) bool {
		return m.Toeggeli != nil && m.Toeggeli.LeftY == 0.9
	})
	// A spectator's move moves nothing.
	say(t, kai, protocol.ToeggeliCommand{Op: protocol.ToeggeliMove, Y: 0.1})

	// Four goals up, and the ball rolling into the right goal.
	rm := h.stateOf("velvet")
	rm.mu.Lock()
	rm.table.state.LeftGoals = 4
	rm.table.state.LeftY, rm.table.state.RightY = 0, 0
	rm.table.state.BallX, rm.table.state.BallY, rm.table.vx, rm.table.vy = 0.97, 0.5, 1.2, 0
	rm.mu.Unlock()
	over := readTable(t, sven, "the result", func(m protocol.ServerMessage) bool {
		return m.Toeggeli != nil && m.Toeggeli.Phase == protocol.ToeggeliOver
	}).Toeggeli
	if over.Winner != "jan" || over.LeftGoals != 5 || over.RightY != 0 {
		t.Fatalf("the result reads %+v", over)
	}
	eventually(t, "the win is kept", func() bool {
		got := kept.all()
		return len(got) == 1 && got[0] == "velvet/jan"
	})
	readTable(t, kai, "the table clears", func(m protocol.ServerMessage) bool {
		return m.Toeggeli != nil && m.Toeggeli.Phase == protocol.ToeggeliCleared
	})
	eventually(t, "the table is free", func() bool {
		rm.mu.Lock()
		defer rm.mu.Unlock()
		return rm.table == nil
	})
}

func TestToeggeliWalkAwayKeepsNoWin(t *testing.T) {
	h, url, kept := tableHub(t)
	jan := dial(t, url, "jan:member")
	sven := dial(t, url, "sven:member")
	eventually(t, "both riders joined", func() bool { return h.Presence("velvet").Connected == 2 })
	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliChallenge, To: "sven"})
	readTable(t, sven, "the challenge", func(m protocol.ServerMessage) bool { return m.Invite != nil })
	say(t, sven, protocol.ToeggeliCommand{Op: protocol.ToeggeliAccept, To: "jan"})
	readTable(t, jan, "the match", func(m protocol.ServerMessage) bool { return m.Toeggeli != nil })

	// A second challenge while the table is taken is turned away.
	say(t, sven, protocol.ToeggeliCommand{Op: protocol.ToeggeliChallenge, To: "jan"})
	if got := readTable(t, sven, "a refusal", func(m protocol.ServerMessage) bool { return m.Error != nil }); got.Error.Code != "conflict" {
		t.Fatalf("a busy table took a challenge: %+v", got.Error)
	}

	rm := h.stateOf("velvet")
	rm.mu.Lock()
	rm.table.state.RightGoals = 3
	rm.mu.Unlock()
	say(t, sven, protocol.ToeggeliCommand{Op: protocol.ToeggeliLeave})
	over := readTable(t, jan, "the walk-away", func(m protocol.ServerMessage) bool {
		return m.Toeggeli != nil && m.Toeggeli.Phase == protocol.ToeggeliOver
	}).Toeggeli
	if over.Ended != "left" || over.Winner != "" {
		t.Fatalf("a walk-away reads %+v", over)
	}
	if got := kept.all(); len(got) != 0 {
		t.Fatalf("a walk-away was kept as a win: %v", got)
	}
}

// A challenge leaves every screen that shows it: when the challenger asks
// someone else, and when nobody answers. A screen that reconnects while one
// stands gets it again.
func TestToeggeliChallengeEnds(t *testing.T) {
	h, url, _ := tableHub(t)
	var ahead atomic.Int64
	h.now = func() time.Time { return time.Now().Add(time.Duration(ahead.Load())) }
	jan := dial(t, url, "jan:member")
	sven := dial(t, url, "sven:member")
	kai := dial(t, url, "kai:member")
	eventually(t, "three riders joined", func() bool { return h.Presence("velvet").Connected == 3 })
	hears := func(conn *websocket.Conn, what, to string, gone bool) {
		t.Helper()
		readTable(t, conn, what, func(m protocol.ServerMessage) bool {
			return m.Invite != nil && m.Invite.From == "jan" && m.Invite.To == to && m.Invite.Gone == gone
		})
	}

	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliChallenge, To: "sven"})
	hears(sven, "the challenge", "sven", false)
	ahead.Store(int64(toeggeliInviteGap))
	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliChallenge, To: "kai"})
	hears(sven, "the challenge moving on", "sven", true)
	hears(jan, "their own challenge moving on", "sven", true)
	hears(kai, "the new challenge", "kai", false)
	hears(dial(t, url, "kai:member"), "the challenge on a second screen", "kai", false)

	ahead.Store(int64(toeggeliInviteGap + toeggeliInviteFor))
	hears(kai, "the challenge lapsing", "kai", true)
	hears(jan, "their own challenge lapsing", "kai", true)
}

// Across a hidden pair (#3202) a challenge ends for its sender as any other
// does, and the hidden rider hears nothing of it.
func TestToeggeliChallengeAcrossAHiddenPair(t *testing.T) {
	h, url := hiddenHub(t, hidPair{"jan", "sven"})
	jan := dial(t, url, "jan:member")
	sven := dial(t, url, "sven:member")
	eventually(t, "both riders joined", func() bool { return h.Presence("velvet").Connected == 2 })

	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliChallenge, To: "sven"})
	readTable(t, jan, "their own challenge", func(m protocol.ServerMessage) bool { return m.Invite != nil && !m.Invite.Gone })
	say(t, sven, protocol.ToeggeliCommand{Op: protocol.ToeggeliAccept, To: "jan"})
	readTable(t, sven, "a refusal and no challenge", func(m protocol.ServerMessage) bool {
		if m.Invite != nil {
			t.Fatalf("a hidden challenge arrived: %+v", m.Invite)
		}
		return m.Error != nil
	})
	say(t, jan, protocol.ToeggeliCommand{Op: protocol.ToeggeliDecline, To: "sven"})
	readTable(t, jan, "it taken back", func(m protocol.ServerMessage) bool { return m.Invite != nil && m.Invite.Gone })
	// Two ticks on, still nothing.
	ticks := 0
	readTable(t, sven, "two ticks", func(m protocol.ServerMessage) bool {
		if m.Invite != nil {
			t.Fatalf("a hidden challenge was heard ending: %+v", m.Invite)
		}
		if m.Tick != nil {
			ticks++
		}
		return ticks == 2
	})
}
