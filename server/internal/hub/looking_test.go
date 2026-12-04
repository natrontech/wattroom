package hub

import (
	"encoding/json"
	"log/slog"
	"slices"
	"testing"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// A rider is looking while any screen of theirs has WattRoom in view, and a
// screen that never said counts as one: a push held back too often is a
// smaller fault than one shown over the app.
func TestLookingIsAnyScreenInView(t *testing.T) {
	h := New(slog.New(slog.DiscardHandler), nil, nil)
	desk, phone := &lobbyClient{rider: "jan"}, &lobbyClient{rider: "jan"}
	h.mu.Lock()
	h.lobby[desk], h.lobby[phone] = "jan", "jan"
	h.mu.Unlock()
	say := func(c *lobbyClient, looking bool) {
		raw, _ := json.Marshal(protocol.LobbyClientMessage{Looking: &looking})
		if sends := h.lanes.heard(c, raw); len(sends) != 0 {
			t.Fatalf("looking earned frames: %+v", sends)
		}
	}

	if !h.Looking("jan") {
		t.Fatal("two screens that never said are not looking")
	}
	say(desk, false)
	if !h.Looking("jan") {
		t.Fatal("the phone still in view does not count")
	}
	say(phone, false)
	if h.Looking("jan") {
		t.Fatal("both screens out of view still count as looking")
	}
	say(phone, true)
	if !h.Looking("jan") || h.Looking("sven") {
		t.Fatal("looking is not per rider")
	}
}

// The first voice connection opens a call; a second, or another tab of the
// same rider, does not. The reconciler's refill after a restart is no call.
func TestCallStartedOnTheFirstJoinOnly(t *testing.T) {
	h := New(slog.New(slog.DiscardHandler), nil, nil)
	var heard []string
	h.SetCallStarted(func(channel, rider, name string) { heard = append(heard, channel+" "+rider+" "+name) })

	h.VoiceJoined("velvet", "kim", "Kim")
	h.VoiceJoined("velvet", "lena", "Lena")
	h.VoiceLeft("velvet", "kim")
	h.VoiceLeft("velvet", "lena")
	h.VoiceJoined("velvet", "lena", "Lena")
	h.VoiceSync("cave", map[string]string{"kim": "Kim"}, h.now())

	if want := []string{"velvet kim Kim", "velvet lena Lena"}; !slices.Equal(heard, want) {
		t.Fatalf("heard %v, want %v", heard, want)
	}
}
