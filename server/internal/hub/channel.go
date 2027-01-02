// One live room's state and the mutations clients make to it. Everything here
// runs on the room's own goroutine (see tick.go) or under its lock — the
// `Locked` suffix marks the ones that assume the caller already holds it.
package hub

import (
	"sort"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

type channelState struct {
	// The room's clock. time.Now in production; the tests move it so a
	// sample's timeline second is theirs to choose (#791).
	now     func() time.Time
	channel string
	// A plan whose session was cancelled before its count-in (#4562),
	// waiting to be given back outside the lock. Caller holds mu.
	givenBack string
	// Closed when the room is deleted (#618) — the tick goroutine is the
	// only reader, and it returns rather than ticking for a room nobody
	// can reach any more.
	stop chan struct{}
	// The hub's count of hand-offs in flight — the ride saver mid-retry, the
	// recap keeper — so a shutdown waits for them (audit 2026-09-09). Nil in
	// a room built without a hub (tests); nothing then waits.
	pending *sync.WaitGroup
	mu      sync.Mutex
	clients map[*client]struct{}
	metrics map[string]protocol.RiderMetrics // keyed by rider id, drained each tick
	cheers  []protocol.Cheer                 // this second's reactions, drained each tick
	// Who sent each of `cheers`, index for index: the wire names a cheer's
	// sender by name alone, and a hidden pair is sorted by id (#3202).
	cheerFrom []string
	board     []protocol.Board // this second's soundboard fires, drained the same way
	// What each rider still has sounding, so a rider who joins mid-clip both
	// hears it and sees who fired it (#1681). Unlike `board` this is NOT
	// drained: a fire is one tick, but the sound it started is not.
	sounding map[string]firing
	events   eventLog // what the room did, drained each tick (#321)
	session  *session
	record   *accumulator
	music    *jukebox
	// riders ever seen this session, so someone who left before the end still
	// gets their ride; saved guards against persisting one session twice.
	sprint *sprint
	// The sprint block the timeline has already armed (#2016) — without it
	// the tick would re-arm once a second for the whole block, wiping the
	// samples the podium is computed from. Zero value is "none yet", and it
	// is keyed by the session's run so a restart or a new pick lets go.
	armedBlock armedSprintKey
	game       gameMode
	lastGame   *protocol.GameState
	// The running game's roster, merged from seen on every tick (#1581).
	gameRoster map[string]protocol.Rider
	// The mode's id, for the ledger; and the tick that first saw it done,
	// zero while it runs (#1575, #1579).
	gameMode string
	// The race this run's record belongs to (#3722), kept past its card's
	// linger and a second End until the next run starts: the close and any
	// late replay stand the record where it raced.
	ridden     *raceRun
	gameDoneAt time.Time
	// The workout session a game started inside rides (#2830): the game
	// ends with it. Empty for a game that opened its own session.
	gameHost string
	seen     map[string]protocol.Rider
	// First-seen order this session — the SPEC medal tie-break.
	seenOrder []string
	saved     bool
	// Closed once the rides the last close handed the saver are saved; nil
	// when it handed over none, and nothing is there to amend.
	ridesSaved chan struct{}
	// What the close handed the saver, for a backfill that arrives after it (#1536).
	savedMeta  protocol.SessionState
	savedStart time.Time
	// Each rider's ride start as the close saved it (#2814).
	savedStarts map[string]time.Time
	// kind+rider → last accepted time: limits are per RIDER, not per socket —
	// a second tab must not double every allowance (audit #219).
	lastInput map[string]time.Time
	// rider id → last live sample, 0 W included: a trainer that is CONNECTED
	// and talking (#251). Its one reader is the wattroom_room_riding gauge,
	// which the deploy guard on laub-wattroom-001 refuses to restart under —
	// and a rider resting between intervals must still hold that guard, so
	// this deliberately stays the looser signal. Entries go stale harmlessly;
	// the map is bounded by riders ever seen.
	lastMetric map[string]time.Time
	// rider id → last sample with watts on it. Riding is a thing a rider does,
	// not a thing their trainer does (#1016): a paired trainer publishes 0 W
	// at 1 Hz forever, so stamping every sample marked anyone with a tab open
	// as riding on their friends' screens.
	lastWatts map[string]time.Time
	// The phase the timeline last spoke a line about (#359) — a transition
	// says it once, not every tick it stays there.
	phaseSaid string
	// Pings the lobby (#251) when the tick sees phase or the riding set change.
	changed func(riders []string)
	// When the tick first found this room forgettable — empty, quiet and
	// between sessions (forget.go). Zero the rest of the time, which is how
	// the window restarts.
	emptySince time.Time
	// When the tick first found a paused session with nobody left to resume
	// it — no socket, nobody in voice (#2813). Its own stamp: emptySince is
	// zeroed for any open session. Zero the rest of the time.
	abandonedSince time.Time
	// Asks the hub to forget this room, reporting whether it did (#2297).
	// Called from the tick goroutine holding no lock, and the tick returns
	// on a yes. Nil for a room built without a hub (tests), which then ticks
	// for as long as anything runs it.
	forget func() bool
	// Asks autoplay to refill the deck after a command ran it dry (#676).
	// Called outside the room lock; nil for a room nobody wired.
	deckIdled func()
	// Records a pool track the deck just played through or skipped (#269),
	// the substrate smart shuffle weights by. Called outside the room lock
	// and BEFORE deckIdled, so the track that just ended is already in the
	// history the refill weights against; nil for a room nobody wired.
	deckPlayed func(trackEvent)
	// Voice (#467): who is in the channel now, folded to rider ids by the
	// hub from LiveKit's state, and how long each of them was in it while
	// the timeline ran — the session voice bonus's input. Bounded by the
	// channel's participants; reset on start.
	voiceNow map[string]struct{}
	voiceMs  map[string]int64
	// Sensor claims (#610): rider id → kind → the screen holding it. Bounded
	// by riders present times the four kinds; see pairing.go for why the hub
	// arbitrates something the browser owns.
	claims map[string]map[string]holder
	// Claim answers waiting for the tick goroutine to write them — the only
	// writer per socket.
	pendingPairing map[*client]protocol.SensorPairing
	// Pokes waiting for the same writer. A slice preserves simultaneous pokes
	// from different riders instead of letting the last one erase the first.
	pendingPokes map[*client][]protocol.Poke
	// Cheers from afar (#3275), each for its rider's sockets alone, riding
	// their copy of the next tick.
	pendingAfar map[*client][]protocol.Cheer
	// Who has stepped out (#706). Keyed by rider, not by socket: the same
	// person on a desktop and a phone is one presence, and a rider is away
	// because they said so on one of their screens, not because one of them
	// happened to be the socket that asked. Emptied as the rider's last
	// socket goes, so away never outlives being in the room.
	// The value is the reason from protocol.AwayReasons, "" for plain away;
	// presence in the map is the away-ness, as it always was.
	away map[string]string
	// The lounge's lamp and weather (ADR-0094), flipped by anyone here.
	lounge protocol.LoungeState
	// Where each rider sits in it and what they are doing for a moment. Like
	// away, keyed by rider and gone with their last socket.
	seats  map[string]int
	emotes map[string]roomEmote
	// The table football (toeggeli.go): the match at the table, and the
	// challenges standing, by who sent them.
	table    *table
	invites  map[string]toeggeliInvite
	emoteSeq int
	// Riders whose last socket has gone, and when. The room is not told until
	// the grace window is out (#984): a phone in a garage flaps, and a leave
	// line per flap is a strobe rather than a timeline. Coming back inside the
	// window says nothing at all — no leave, and no second arrival either.
	departed map[string]time.Time
	// Who they were once the window is out, and while voice holds them on the
	// roster (#4090): the socket that knew them has gone by then.
	departedRiders map[string]protocol.Rider
	// Who was in the room while the session ran, and when (ADR-0034): one
	// span per rider, sampled by the tick, reset on start. Bounded by riders
	// ever present in one session.
	present map[string]*span
	// When the recap's clock starts: the first tick that saw anyone this
	// session. Zero between sessions.
	presentSince time.Time
	// Everest together (everest.go): the Ride together session's climb, by
	// rider, reset on start.
	climbs everest
	// The stored recap, waiting for the next tick to carry it to the room.
	// Nil the rest of the time — unlike everything else the tick drains,
	// this one is already durable.
	recap *protocol.SessionRecap
	// Who pressed start — the coach of record for Crew Chief.
	startedBy string
	// The one session a crew session's room opens (docs/SESSIONS.md), its id
	// minted before the room; empty in a voice channel, which mints one per pick.
	sessionID string
	// Who rides which crew session (session_riders.go): a crew session's
	// room says its riders each tick, a voice channel reads its own. Nil in
	// a room built without a hub.
	onSession *sessionRiders
	// The hub's log of who came and went (visits.go); nil in a bare room.
	visits *visits
	xp     XpKeeper
	recaps RecapKeeper
	hider  Hider
}

// newSessionIDLocked is the id the next opened session takes. Caller holds rm.mu.
func (rm *channelState) newSessionIDLocked() string {
	if rm.sessionID != "" {
		return rm.sessionID
	}
	return uuid.NewString()
}

// ridingWindow is how recent a sample must be to count as "riding now".
const ridingWindow = 10 * time.Second

// A poke is deliberately harder to repeat than chat or a cheer.
const pokeCooldown = protocol.PokeCooldownSeconds * time.Second

// ridingLocked names riders who have PEDALLED inside ridingWindow, and
// returns their account ids in the same order — names render, ids identify
// (#649). The caller holds rm.mu.
//
// The window is the hold, and that is the point of it: testing watts on the
// current sample would flicker a rider between riding and online several
// times a minute, because coasting into a corner, freewheeling between
// intervals and reaching for a bottle are all 0 W. Ten seconds of no watts
// is sitting down; two is riding a bike.
//
// On a road a rider rides while their virtual speed is above 0.5 m/s
// (docs/SPEC.md "Route rides", #3028): a descent coasted at 0 W is riding
// however long it lasts, so long as their trainer is still talking. Their
// speed is the bunch's: an offset (#3097) only moves them within it, and a
// rider silent past the window is Resting at its tail.
func (rm *channelState) ridingLocked(now time.Time) (names, ids []string) {
	riding := make(map[string]struct{}, len(rm.lastWatts))
	for id, at := range rm.lastWatts {
		if now.Sub(at) <= ridingWindow {
			riding[id] = struct{}{}
		}
	}
	if rm.session.onRollingRoad() {
		for id, at := range rm.lastMetric {
			if now.Sub(at) <= ridingWindow && rm.session.rides(id) {
				riding[id] = struct{}{}
			}
		}
	}
	// Someone here who pedals on a crew session rides all the same
	// (docs/SESSIONS.md): the channel shows the mark, the session has the
	// numbers.
	if rm.sessionID == "" {
		for c := range rm.clients {
			if ride, on := rm.onSession.of(c.rider.ID, now); on && ride.pedalling {
				riding[c.rider.ID] = struct{}{}
			}
		}
	}
	riders := make([]protocol.Rider, 0, len(riding))
	for id := range riding {
		// `seen` holds only a session's own riders since ADR-0059; a free
		// rider or a spectator pedalling is riding all the same, and is
		// named from their socket.
		rider, ok := rm.seen[id]
		if !ok {
			rider = protocol.Rider{ID: id, Name: rm.nameOfLocked(id)}
		}
		if rider.Name != "" {
			riders = append(riders, rider)
		}
	}
	sort.Slice(riders, func(i, j int) bool { return riders[i].Name < riders[j].Name })
	for _, rider := range riders {
		names = append(names, rider.Name)
		ids = append(ids, rider.ID)
	}
	return names, ids
}

// liveTrainersLocked counts riders whose trainer has spoken inside
// ridingWindow, watts or no watts — what the deploy guard asks about. Kept
// apart from ridingLocked on purpose (#1016): the rider-facing word got
// stricter, and a restart during somebody's rest interval is exactly what
// the guard exists to prevent. The caller holds rm.mu.
func (rm *channelState) liveTrainersLocked(now time.Time) int {
	live := 0
	for _, at := range rm.lastMetric {
		if now.Sub(at) <= ridingWindow {
			live++
		}
	}
	return live
}

func (rm *channelState) allow(kind, riderID string, now time.Time, min time.Duration) bool {
	return rm.allowAhead(kind, riderID, now, min, 0)
}

// allowAhead is allow for presses that may arrive bunched: up to ahead's worth
// of them pass at once (paced, remote.go).
func (rm *channelState) allowAhead(kind, riderID string, now time.Time, min, ahead time.Duration) bool {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if rm.lastInput == nil {
		rm.lastInput = make(map[string]time.Time)
	}
	key := kind + ":" + riderID
	next, ok := paced(rm.lastInput[key], now, min, ahead)
	if ok {
		rm.lastInput[key] = next
	}
	return ok
}

func newChannelState(channel string) *channelState {
	return &channelState{
		now:            time.Now,
		channel:        channel,
		stop:           make(chan struct{}),
		clients:        make(map[*client]struct{}),
		metrics:        make(map[string]protocol.RiderMetrics),
		session:        newSession(),
		record:         newAccumulator(),
		music:          newJukebox(),
		seen:           make(map[string]protocol.Rider),
		lastMetric:     make(map[string]time.Time),
		lastWatts:      make(map[string]time.Time),
		voiceNow:       make(map[string]struct{}),
		voiceMs:        make(map[string]int64),
		present:        make(map[string]*span),
		climbs:         make(everest),
		sounding:       make(map[string]firing),
		away:           make(map[string]string),
		seats:          make(map[string]int),
		emotes:         make(map[string]roomEmote),
		departed:       make(map[string]time.Time),
		departedRiders: make(map[string]protocol.Rider),
	}
}

// riderOf reads a client's rider under the room lock — SetRole can change
// its role while that client's read loop is blocked on the next message.
func (rm *channelState) riderOf(c *client) protocol.Rider {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	return c.rider
}

// refusal is refusalLocked for a caller that does not hold the lock.
func (rm *channelState) refusal(action string, rider protocol.Rider) (code, message string) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	return rm.refusalLocked(action, rider)
}

// autoplayActor is the AddedBy/riderID this feature's own additions carry —
// nobody queued them, the room did, so they earn no DJ credit (#467) and the
// deck's "queued by" line says what actually happened.
const autoplayActor = "Autoplay"

// nameOfLocked is what to call a rider who is in the room right now.
func (rm *channelState) nameOfLocked(riderID string) string {
	for c := range rm.clients {
		if c.rider.ID == riderID {
			return c.rider.Name
		}
	}
	return ""
}
