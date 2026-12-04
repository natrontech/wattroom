// The lobby socket (#251): every signed-in client holds one, and the hub
// pushes an empty ping whenever presence changes anywhere — a roster, voice,
// camera, phase, or riding-set change, or a user coming online. The socket
// carries no data beyond the id of a text channel whose log changed, and that
// only to riders who may enter it (#2435, #2821): clients re-fetch the HTTP
// endpoints they already use, which stay membership-filtered, so nothing here
// can pierce a channel's gate. The one other thing it carries is the rider's
// own lane (rider_lane.go, #4425): a ride alone's phone remote, between one
// rider's screens and never to anyone else. Holding the socket IS being online (WhereIs
// reads it) and closing it is going offline; the keepalive in keepalive.go is
// how the server notices a close that never arrived. What is left once it
// closes is a coarse last active, which the server stamps from OnlineIDs every
// minute in five-minute steps (docs/spec/crew.md).
package hub

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"

	"github.com/coder/websocket"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/safego"
)

type lobbyClient struct {
	conn *websocket.Conn
	// Whose socket this is, set at connect.
	rider string
	// The rider's own lane (rider_lane.go, #4425): frames for this socket
	// alone, and its part in who rides. lane is guarded by riderLanes.mu.
	out  chan []byte
	lane laneSide
	// The session this socket rode in on (#2807), like client's: set at
	// connect and never written again.
	session []byte
	// Size 1: a burst of changes coalesces into one ping per client.
	ping chan struct{}
	// What the queued ping says: the one channel it is about, or "" for
	// everything. Two different reasons coalesce into "", which re-fetches
	// more than needed and never less.
	mu      sync.Mutex
	queued  bool
	channel string
	// The screen said it has WattRoom out of view (Looking). Guarded by mu,
	// and false until it says so: a screen that never does counts as
	// looking, and its rider is pushed nothing.
	away bool
}

// queue asks for a ping about channel ("" is everything).
func (c *lobbyClient) queue(channel string) {
	c.mu.Lock()
	if c.queued && c.channel != channel {
		channel = ""
	}
	c.queued, c.channel = true, channel
	c.mu.Unlock()
	select {
	case c.ping <- struct{}{}:
	default: // a ping is already queued — one is enough
	}
}

// take is the ping the writer sends, and clears what was queued.
func (c *lobbyClient) take() []byte {
	c.mu.Lock()
	channel := c.channel
	c.queued, c.channel = false, ""
	c.mu.Unlock()
	msg, _ := json.Marshal(protocol.LobbyPing{Channel: channel})
	return msg
}

// SetLobbyAuth wires session resolution in after construction — the hub must
// not import the auth package (same late-binding shape as SetChatKeeper).
// Nil keeps the endpoint unmounted-in-effect: it refuses everyone.
func (h *Hub) SetLobbyAuth(auth func(*http.Request) (userID string, ok bool)) {
	h.lobbyAuth = auth
}

// HandleLobbyWS holds one client's lobby socket open until it drops.
func (h *Hub) HandleLobbyWS(w http.ResponseWriter, r *http.Request) {
	if h.lobbyAuth == nil {
		http.Error(w, "presence unavailable", http.StatusNotFound)
		return
	}
	userID, ok := h.lobbyAuth(r)
	if !ok {
		// Before the upgrade, like HandleWS: a plain status beats a WS close code.
		http.Error(w, "not signed in", http.StatusUnauthorized)
		return
	}
	if !h.admitSocket(userID) {
		http.Error(w, "too many open connections for this rider", http.StatusServiceUnavailable)
		return
	}
	defer h.releaseSocket(userID)
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	conn.SetReadLimit(laneReadLimit)
	c := &lobbyClient{conn: conn, rider: userID, session: h.sessionOf(r),
		ping: make(chan struct{}, 1), out: make(chan []byte, laneQueue)}
	h.lanes.add(c)
	h.mu.Lock()
	h.lobby[c] = userID
	h.mu.Unlock()
	// Coming online is itself a presence change — friends panels go green —
	// and it concerns the rider's friends and crew-mates, nobody else (#2324).
	h.tellRider(userID)
	defer func() {
		h.mu.Lock()
		delete(h.lobby, c)
		h.mu.Unlock()
		deliver(h.log, h.lanes.remove(c))
		_ = conn.CloseNow()
		h.tellRider(userID)
	}()

	done := make(chan struct{})
	safego.Go(h.log, "lobby writer", func() {
		// Writer: exits when the reader below returns (done), a write fails,
		// or a ping goes unanswered (keepalive.go — pingOrClose closes the
		// conn, which unblocks the reader below).
		beat := h.keepalive.beat()
		defer beat.Stop()
		for {
			select {
			case <-done:
				return
			case <-beat.C:
				// The lobby has no roster to put a round trip on; only the
				// liveness half matters here (#2131).
				if _, alive := h.keepalive.pingOrClose(r.Context(), conn); !alive {
					return
				}
			case <-c.ping:
				if !lobbyWrite(r.Context(), conn, c.take()) {
					return
				}
			case frame := <-c.out:
				if !lobbyWrite(r.Context(), conn, frame) {
					return
				}
			}
		}
	})
	// Reader: the rider's own lane (rider_lane.go) is all a client sends;
	// this blocks until the socket closes.
	for {
		_, data, err := conn.Read(r.Context())
		if err != nil {
			break
		}
		deliver(h.log, h.lanes.heard(c, data))
	}
	close(done)
}

// lobbyWrite writes one frame, closing the socket when it cannot.
func lobbyWrite(ctx context.Context, conn *websocket.Conn, frame []byte) bool {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	if err := conn.Write(ctx, websocket.MessageText, frame); err != nil {
		_ = conn.CloseNow()
		return false
	}
	return true
}

// PresenceChanged pings every lobby client: something about who-is-where
// changed, re-fetch. Only for a change nobody could name an audience for, or
// whose lookup failed — everything else goes through PresenceChangedFor
// (#2324), because every client pinged here re-runs its whole set of reads.
func (h *Hub) PresenceChanged() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.lobby {
		c.queue("")
	}
}

// ReadChanged pings one rider's own lobby sockets (#2711): they read
// something, so their other devices re-fetch the unread counts. Never anyone
// else's — a read heard by another rider is a read receipt (ADR-0012).
func (h *Hub) ReadChanged(userID string) {
	h.PresenceChangedFor([]string{userID})
}

// DmChanged pings the lobby sockets of the two riders in one conversation
// (#2937): a line, an edit, a delete or a reaction between them, so both
// sides' conversation lists re-fetch now rather than on a poll. Never anyone
// else's — who talks to whom, and when, is theirs.
func (h *Hub) DmChanged(a, b string) {
	h.PresenceChangedFor([]string{a, b})
}

// ChannelChanged pings the lobby sockets of the riders who may enter one text
// channel (audience) about its log (#2435): a client looking at it re-fetches
// that channel and nothing else. Never anyone else's (#2821) — a ping timed to
// every write is the channel's activity, and that is what its gate keeps
// (ADR-0058), from a stranger holding an old id as much as from a banned or
// un-named member.
func (h *Hub) ChannelChanged(channelID string, audience []string) {
	// A set built outside the lock: a crew can be large, and the loop below
	// runs under the hub's one mutex.
	may := make(map[string]bool, len(audience))
	for _, userID := range audience {
		may[userID] = true
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c, userID := range h.lobby {
		if may[userID] {
			c.queue(channelID)
		}
	}
}
