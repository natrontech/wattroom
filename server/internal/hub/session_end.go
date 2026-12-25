package hub

import (
	"context"
	"log/slog"
	"sort"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/safego"
)

// sessionEnd is what one tick hands off when the session has just closed:
// the ride record for the saver, the event for the XP keeper, the recap for
// its keeper. Snapshotted under the lock, persisted outside it.
type sessionEnd struct {
	records []RiderRecord
	// Closed when the records are saved, for an amendment waiting on them.
	ridesSaved chan struct{}
	meta       protocol.SessionState
	// When the timeline started, as the saver is told: one value, computed
	// once, so a later amendment finds the same ride (#1536).
	startedAt time.Time
	closed    *SessionClosed
	recap     *protocol.SessionRecap
	recaps    RecapKeeper
}

// abandonedSessionAfter is how long a paused session, or one riding
// together, may sit with nobody in the channel before the hub ends it
// (docs/spec/voice.md, #2813).
const abandonedSessionAfter = 10 * time.Minute

// endAbandonedSessionLocked ends a session nobody is left to ride (#2813):
// a paused one, and one riding together. Neither has a clock to run out, so
// a paused one's rides waited for the coach or an admin, and a deploy
// discarded them first; ended here, the same tick's closeLocked saves them.
// Riding together runs until its coach ends it, so a coach who closed the
// tab left it running for good, listed in the crew's sessions, where Join
// the ride could pick it over the live one. A countdown and a timed run are
// left alone: their own clocks close them. Called from the empty room's
// tick. Caller holds rm.mu.
func (rm *channelState) endAbandonedSessionLocked(now time.Time) {
	together := rm.session.together && rm.session.phase == "running"
	if (rm.session.phase != "paused" && !together) || len(rm.voiceNow) > 0 {
		rm.abandonedSince = time.Time{}
		return
	}
	if rm.abandonedSince.IsZero() {
		rm.abandonedSince = now
	}
	if now.Sub(rm.abandonedSince) >= abandonedSessionAfter {
		rm.session.end(now)
		rm.abandonedSince = time.Time{}
	}
}

// closeLocked snapshots the session exactly once, on the tick its phase
// crosses to done — nil on every other tick. Caller holds rm.mu.
func (rm *channelState) closeLocked(state protocol.SessionState, now time.Time, saving bool) *sessionEnd {
	if state.Phase != "done" || rm.saved {
		return nil
	}
	rm.saved = true
	end := &sessionEnd{meta: state, startedAt: time.UnixMilli(now.UnixMilli() - int64(state.Elapsed)*1000)}
	// Riding together (docs/SESSIONS.md), each rider's own free ride is their
	// ride, saved by their own screen: the session keeps the recap alone.
	if saving && !rm.session.together {
		// What a backfill after the close amends against (#1536): the same
		// start per rider, or the amendment finds no ride to grow — a replay
		// that lands after the close can reach back before a rider's first
		// sample, and FindRideAt keys on the start.
		rm.savedMeta, rm.savedStart = state, end.startedAt
		rm.savedStarts = make(map[string]time.Time, len(rm.seenOrder))
		for _, id := range rm.seenOrder {
			if record, ok := rm.record.byRider[id]; ok {
				samples := record.inOrder()
				start := riderStart(end.startedAt, samples)
				rm.savedStarts[id] = start
				rr := RiderRecord{Rider: rm.seen[id], Samples: samples, StartedAt: start}
				if r := rm.recorderLocked(); r != nil {
					rr.Samples = r.stamp(id, rr.Samples, rm.session.route)
					rr.Road = r.recordRoad(id, rm.session.route)
				}
				end.records = append(end.records, rr)
			}
		}
	}
	if end.records != nil {
		end.ridesSaved = make(chan struct{})
		rm.ridesSaved = end.ridesSaved
	}
	if rm.xp != nil {
		end.closed = rm.closedLocked(state, now)
	}
	// A session that ran leaves a recap; one that never started leaves
	// nothing, which is what an empty presence map means.
	if rm.recaps != nil && len(rm.present) > 0 {
		snapshot := rm.recapLocked(state, now)
		end.recap, end.recaps = &snapshot, rm.recaps
	}
	return end
}

// handOff persists a closed session outside the lock, like every other
// hand-off; nil is every tick on which nothing closed.
func (rm *channelState) handOff(log *slog.Logger, now func() time.Time, saver SessionSaver, end *sessionEnd) {
	if end == nil {
		return
	}
	if end.records != nil {
		// Fire and hand off: the tick loop never blocks on the database.
		// The saver owns timeouts and retries (#235); the goroutine exits
		// when its bounded retry policy returns — minutes at worst — and
		// the hub counts it so a shutdown waits for it.
		rm.detach(log, "session save "+rm.channel, func() {
			defer close(end.ridesSaved)
			saver.SaveSession(context.Background(), rm.channel, end.meta.ID,
				end.meta.WorkoutName, end.meta.WorkoutJSON, end.startedAt, end.records)
		})
	}
	// The keeper returns at once (it queues its own I/O).
	if end.closed != nil {
		rm.xp.SessionClosed(*end.closed)
	}
	// On its own goroutine because this one reaches the database: the keeper
	// writes the row and posts it back for the next tick to carry (ADR-0034).
	if end.recap != nil {
		channel, session := rm.channel, end.meta.ID
		rm.detach(log, "session recap "+channel, func() { end.recaps.SaveRecap(channel, session, *end.recap) })
	}
}

// detach runs fn on its own goroutine like safego.Go, counted on the hub's
// hand-offs while it runs so Drain can wait for it.
func (rm *channelState) detach(log *slog.Logger, where string, fn func()) {
	if rm.pending == nil {
		safego.Go(log, where, fn)
		return
	}
	rm.pending.Add(1)
	safego.Go(log, where, func() {
		defer rm.pending.Done()
		fn()
	})
}

// closedLocked is the session as the XpKeeper hears it (#467): everyone who
// rode, everyone who was in voice, and who pressed start. Caller holds rm.mu.
func (rm *channelState) closedLocked(state protocol.SessionState, now time.Time) *SessionClosed {
	ev := &SessionClosed{Channel: rm.channel, SessionID: state.ID, StartedBy: rm.startedBy, Seconds: state.Elapsed, At: now}
	if b := rm.session.bunch; b != nil {
		ev.DistanceM, ev.ClimbedM = b.distance(), b.climbed
	}
	for _, id := range rm.seenOrder {
		ev.Riders = append(ev.Riders, SessionRider{
			ID: id, Rode: rm.record.count(id) >= protocol.MinRideSamples,
			VoiceSeconds: int(rm.voiceMs[id] / 1000),
		})
	}
	// Voice-only people — a coach without a trainer, a spectator on the
	// call — in a stable order, since the map has none.
	var listeners []string
	for id := range rm.voiceMs {
		if _, rode := rm.seen[id]; !rode {
			listeners = append(listeners, id)
		}
	}
	sort.Strings(listeners)
	for _, id := range listeners {
		ev.Riders = append(ev.Riders, SessionRider{ID: id, VoiceSeconds: int(rm.voiceMs[id] / 1000)})
	}
	return ev
}
