// A game in a voice channel (#31): starting and ending the mode, and — since
// #2597 — the session a game opens and closes. The rules live in the modes;
// this is the room's side of them.
package hub

import (
	"maps"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// startGame begins a mode. The refusal names the reason (#1582): a game
// already running and a mode that does not exist ask different things of
// the coach. Empty means started.
//
// A game is a session (docs/SPEC.md's glossary, #2597): with none open — or
// only the starter's own pick, never started — it opens one with the starter
// coaching, so its riders' rides, XP and recap are kept like a workout's. A
// game inside a workout session already running rides that session.
func (rm *channelState) startGame(mode string, rider protocol.Rider, now time.Time) string {
	_, refusal := rm.startGameOn(mode, nil, 0, rider, now)
	return refusal
}

// startGameOn is startGame on a road (#3095). The road is the session's, so
// only a game that opens the session sets it; one inside a running session
// rides that session's road. Returns errors.md's code and the refusal, or
// two empty strings when it started.
func (rm *channelState) startGameOn(mode string, route *routeRide, minutes int, rider protocol.Rider, now time.Time) (code, refusal string) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	// Again under the lock (#4153): the socket's check ran before the road's
	// database reads, and a pick or start may have landed since.
	if code, refusal := rm.refusalLocked("game", rider); code != "" {
		return code, refusal
	}
	if rm.game != nil && !rm.game.done() {
		return "invalid_request", refuseGameRunning
	}
	opens := !rm.session.open() || rm.session.phase == "idle"
	if route != nil && !opens {
		return "invalid_request", "A game inside a running session rides the session's road."
	}
	next := newGameMode(mode, now)
	if isRace(mode) {
		// Opt-in and on a road of its own (ADR-0067): it opens its session,
		// never rides inside a workout or a bunch.
		if route == nil || !opens {
			return "invalid_request", refuseRaceRoad
		}
		switch {
		case mode == modeRace:
			minutes = 0
		case minutes == 0 && mode == modeLastLight:
			minutes = protocol.LastLightDefaultMinutes
		case minutes == 0 && mode == modeWheelrace:
			minutes = protocol.WheelraceDefaultMinutes
		}
		next = newSampledGame(newRaceRun(route.profile, mode, minutes, now), now)
	}
	if next == nil {
		return "invalid_request", refuseNoSuchMode
	}
	rm.gameHost = rm.session.id
	if opens {
		rm.session.begin(rm.newSessionIDLocked(), rider.ID, rider.Name)
		rm.session.route = route
		rm.session.runGame(mode, gameModeNames[mode], now)
		rm.resetRunLocked(rider.ID)
		rm.gameHost = ""
	}
	rm.game = next
	rm.gameMode = mode
	if r := raceOf(next); r != nil {
		rm.ridden = r
	}
	rm.gameDoneAt = time.Time{}
	// The game's own roster (#1581): the tick merges rm.seen into it, so a
	// session start — which resets rm.seen for the new ride — does not blank
	// the names and FTPs the running game scores against.
	rm.gameRoster = make(map[string]protocol.Rider)
	return "", ""
}

// bunchLeaderLocked is who sets the bunch's pace in the seconds its plan
// leaves open: Team Relay's front rider (#3030), or nobody. Caller holds
// rm.mu.
func (rm *channelState) bunchLeaderLocked() string {
	if r := relayOf(rm.game); r != nil {
		return r.leader()
	}
	return ""
}

// gamePacer is a mode that asks the whole bunch for one %FTP on a road
// (#3114): Backyard and Collective Ramp their line, Floor is Lava the middle
// of its called zone. 0 asks nothing.
type gamePacer interface{ pacePct() float64 }

// bunchAsksLocked is what the running game asks the bunch to ride, or 0.
// Caller holds rm.mu.
func (rm *channelState) bunchAsksLocked() float64 {
	g := rm.game
	if g == nil || g.done() {
		return 0
	}
	if s, ok := g.(*sampledGame); ok {
		g = s.gameMode
	}
	if p, ok := g.(gamePacer); ok {
		return p.pacePct()
	}
	return 0
}

// endGame stops the running mode; false when nothing was running (#1582).
// It is the coach's out, and off a road the only end Team Relay has — there
// relay.done() is never true; on one the road's end finishes it (#3030).
func (rm *channelState) endGame(now time.Time) bool {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if rm.game == nil {
		return false
	}
	rm.stopGameLocked(now)
	return true
}

// stopGameLocked lets the running mode go, and with it the session it opened
// (#2597). It puts the ending on the timeline itself, unless the game already
// announced its own: advanceGameLocked stamped gameDoneAt on the tick it put a
// "won" or "gameEnded" line up, and a coach clearing a finished game's podium
// is not a second ending. Caller holds rm.mu.
func (rm *channelState) stopGameLocked(now time.Time) {
	// A race stopped under way ends as a finished one does (#3658): whoever
	// is not over the line is out of it, and its riders keep their card for
	// the linger. A second End clears it.
	if r := raceOf(rm.game); r != nil && r.close() {
		gs := rm.game.state(now)
		rm.lastGame, rm.gameDoneAt = &gs, now
		rm.events.add(gameEndedLine(gs.Mode, gs.Round, now), now)
		rm.endGameSessionLocked(now)
		return
	}
	if rm.game != nil && rm.gameDoneAt.IsZero() {
		gs := rm.game.state(now)
		rm.events.add(gameEndedLine(gs.Mode, gs.Round, now), now)
	}
	rm.game, rm.lastGame, rm.gameDoneAt, rm.gameHost = nil, nil, time.Time{}, ""
	rm.endGameSessionLocked(now)
}

// endAbandonedGameLocked ends a game nobody is left to play, with its session
// (#2597): it has no length to run out, and a session left running holds the
// room for good. After the presence grace, so a reload is not an end. Called
// from the empty room's tick. Caller holds rm.mu.
func (rm *channelState) endAbandonedGameLocked(now time.Time) {
	if rm.session.game != "" && rm.session.open() &&
		now.Sub(rm.lastPresentLocked()) >= presenceGrace {
		rm.stopGameLocked(now)
	}
}

// endOrphanedGameLocked ends a game whose workout session is over (#2830). A
// game started inside a workout rides that session and plays only its riders
// (ADR-0059); once the workout is done or ended it has none, and left running
// it scored everyone as silent, eliminated them on one tick and paid a win to
// whoever came first in the map. It ends the way a coach's End would: its own
// line, no podium. Caller holds rm.mu.
func (rm *channelState) endOrphanedGameLocked(now time.Time) {
	if rm.game == nil || rm.gameHost == "" || !rm.gameDoneAt.IsZero() {
		return
	}
	// state() first: the tick that crosses the workout's end sees it done.
	rm.session.state(now)
	if rm.session.id != rm.gameHost || !rm.session.open() {
		rm.stopGameLocked(now)
	}
}

// endGameSessionLocked closes a session a game opened, if one is open; the
// tick that sees it done saves its rides and writes its recap. Caller holds
// rm.mu.
func (rm *channelState) endGameSessionLocked(now time.Time) {
	if rm.session.game != "" && rm.session.open() {
		rm.session.end(now)
	}
}

// resetRunLocked starts a new ride's record: a workout's start or a game's
// session. The record must not blend two sessions, and the last one's
// presence must not leak into the new recap (ADR-0034). Caller holds rm.mu.
func (rm *channelState) resetRunLocked(starter string) {
	rm.record.reset()
	rm.seen = make(map[string]protocol.Rider)
	rm.seenOrder = nil
	rm.saved, rm.ridesSaved = false, nil
	rm.voiceMs = make(map[string]int64)
	rm.present = make(map[string]*span)
	rm.presentSince = time.Time{}
	rm.climbs = make(everest)
	rm.startedBy = starter
	rm.ridden = nil
}

// gameRosterLocked is the roster the game scores against: everyone the room
// has seen this session, remembered across a session start (#1581). Caller
// holds rm.mu.
func (rm *channelState) gameRosterLocked() map[string]protocol.Rider {
	if rm.gameRoster == nil {
		rm.gameRoster = make(map[string]protocol.Rider)
	}
	maps.Copy(rm.gameRoster, rm.seen)
	return rm.gameRoster
}

// gameLinger keeps a finished game's podium on the tick as long as the
// sprint keeps its own (#1579); then the room lets the game go, instead of
// stapling "done" to every tick until a coach pressed end.
const gameLinger = sprintLinger

// advanceGameLocked runs the game's tick and owns its ending (#1575, #1579):
// the first tick that sees it done puts the winner on the timeline once and
// names them for the XP ledger; gameLinger later the game is let go. Caller
// holds rm.mu; the returned winner is handed to the keeper after the unlock.
func (rm *channelState) advanceGameLocked(now time.Time) (winner string) {
	rm.endOrphanedGameLocked(now)
	if rm.game == nil {
		rm.lastGame = nil
		return ""
	}
	samples := make(map[string]int, len(rm.metrics))
	for id, m := range rm.metrics {
		// Only the session's own riders play (ADR-0059).
		if rm.session.rides(id) {
			samples[id] = m.Watts
		}
	}
	// The flag lines the field up (#3658): who the session has on its
	// timeline then, on the numbers they carry then.
	// Whoever joins it later rides it too (#3175).
	if r := raceOf(rm.game); r != nil {
		if r.due(now) {
			r.line(rm.raceFieldLocked())
		} else if r.admitting() {
			field, ergByRoad := rm.raceFieldLocked()
			r.admit(field, ergByRoad, now)
		}
	}
	rm.game.advance(now, samples, rm.gameRosterLocked())
	if r := rm.raceLocked(); r != nil {
		r.track(rm.session.state(now).Elapsed, rm.clients, now)
	}
	// Team Relay on a road finishes where the road does (#3030).
	if r := relayOf(rm.game); r != nil && rm.session.bunch.finished() {
		r.finished = true
	}
	gs := rm.game.state(now)
	rm.lastGame = &gs
	if !rm.game.done() {
		return ""
	}
	if rm.gameDoneAt.IsZero() {
		rm.gameDoneAt = now
		// The game's end is its session's (#2597): this tick closes it, and
		// the podium lingers on while the rides are saved.
		rm.endGameSessionLocked(now)
		if len(gs.Podium) > 0 {
			rm.events.add(sessionLine("won", gs.Podium[0].Name, gs.Mode, time.Time{}, now), now)
			return gs.Podium[0].RiderID
		}
		// Not every game ends with a winner, and the ones that do not used to
		// end in silence: a collective ramp finishes on the room's average
		// falling off the line and builds no podium, so the timeline said
		// nothing about a game the whole room had just ridden (ADR-0022).
		rm.events.add(gameEndedLine(gs.Mode, gs.Round, now), now)
		return ""
	}
	if now.Sub(rm.gameDoneAt) > gameLinger {
		rm.game, rm.lastGame, rm.gameDoneAt, rm.gameHost = nil, nil, time.Time{}, ""
	}
	return ""
}
