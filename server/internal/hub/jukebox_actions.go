// One method per jukebox command, dispatched from applyWithRefusal: what
// each verb does to the deck, the queue and the history, and the room event
// it earns. Everything here runs under the room lock, like the switch it
// was.
package hub

import (
	"slices"
	"strconv"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

// onAdd is the "add" command.
func (j *jukebox) onAdd(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// House radio is one station: on the deck or waiting, a second "add" is
	// the same wish. Two surfaces switch it on, and each press used to queue
	// another copy.
	if cmd.Radio && j.hasRadio() {
		return nil, false, ""
	}
	entry, ok, refusal := j.newEntry(cmd, addedBy)
	if !ok {
		return nil, false, refusal
	}
	if riderID != "" {
		j.owners[entry.ID] = riderID
	}
	if j.state.Current == nil {
		// An empty deck plays immediately — adding the first song IS
		// pressing play, and one action gets one line: the now-playing
		// one, which names who queued it anyway.
		j.play(entry, now)
		return []protocol.ChannelEvent{nowPlaying(*j.state.Current, now)}, true, ""
	}
	j.enqueue(entry)
	if isPlaylist(entry) {
		// A playlist earns one line naming the set, not fifty naming
		// its tracks — the burst rule #321 already applies to adds.
		line := deckLine("queuedPlaylist", addedBy, entry.PlaylistTitle, now)
		line.Count = len(entry.Tracks)
		return []protocol.ChannelEvent{line}, true, ""
	}
	return []protocol.ChannelEvent{deckLine("queued", addedBy, entry.Title, now)}, true, ""
}

// onRemove is the "remove" command.
func (j *jukebox) onRemove(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	i := j.indexOf(cmd.EntryID)
	if i < 0 {
		return nil, false, ""
	}
	removed := j.state.Queue[i]
	owner := j.owners[removed.ID]
	j.state.Queue = append(j.state.Queue[:i], j.state.Queue[i+1:]...)
	delete(j.owners, removed.ID)
	j.pending = &pendingUndo{
		entry: removed, ownerID: owner, fromQueue: true, queueIndex: i,
		expiresAt: now.Add(undoWindow),
	}
	return []protocol.ChannelEvent{deckLine("removed", addedBy, removed.Title, now)}, true, ""
}

// onRestore is the "restore" command.
func (j *jukebox) onRestore(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// Puts back exactly what remove/skipPlaylist last dropped, within the
	// grace window — the toast's undo button, and nothing else reaches
	// this action. A stale or already-used pending is a no-op, not an
	// error: the toast may have raced its own timeout.
	p := j.pending
	j.pending = nil
	if p == nil || now.After(p.expiresAt) {
		return nil, false, ""
	}
	if p.fromQueue {
		i := min(p.queueIndex, len(j.state.Queue))
		next := make([]protocol.JukeboxEntry, 0, len(j.state.Queue)+1)
		next = append(next, j.state.Queue[:i]...)
		next = append(next, p.entry)
		next = append(next, j.state.Queue[i:]...)
		j.state.Queue = next
		if p.ownerID != "" {
			j.owners[p.entry.ID] = p.ownerID
		}
		return []protocol.ChannelEvent{deckLine("restored", addedBy, p.entry.Title, now)}, true, ""
	}
	// A skipped song or playlist: give the deck back what it was doing, and put
	// whatever took its place at the front of the queue rather than
	// discarding it — the room only moved on a few seconds ago.
	// House radio waits last, as it does everywhere else (#4737).
	switch cur := j.state.Current; {
	case cur == nil:
	case cur.Radio:
		j.enqueue(*cur)
	default:
		j.state.Queue = append([]protocol.JukeboxEntry{*cur}, j.state.Queue...)
	}
	restored := p.entry
	j.state.Current = &restored
	j.state.Playing = p.wasPlaying
	j.state.PositionSec = p.positionSec
	j.state.AnchorMs = now.UnixMilli()
	// Its play so far went with the skip; the credit starts counting again.
	j.playedMs, j.runningSince = 0, now.UnixMilli()
	if p.ownerID != "" {
		j.owners[restored.ID] = p.ownerID
	}
	// Undoes the remember() the skip earned — it did not actually finish,
	// so it should not sit in "just played". By its id: the deck may have
	// moved on by itself since, and the newest row is then another song's.
	j.state.History = slices.DeleteFunc(j.state.History, func(e protocol.JukeboxEntry) bool {
		return e.ID == p.playID
	})
	title := restored.Title
	if isPlaylist(restored) {
		title = restored.PlaylistTitle
	}
	return []protocol.ChannelEvent{deckLine("restored", addedBy, title, now)}, true, ""
}

// onVote is the "vote" command.
func (j *jukebox) onVote(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// One vote per rider, toggled — and a vote that lands FLOATS the
	// entry past every lower-voted one ahead of it, which is the whole
	// point of upvoting a party queue.
	i := j.indexOf(cmd.EntryID)
	if i < 0 || riderID == "" {
		return nil, false, ""
	}
	// Rebuilt, never mutated in place: the snapshot clone shares these
	// backing arrays with a marshal running outside the room lock (#219).
	entry := &j.state.Queue[i]
	next := make([]string, 0, len(entry.Voters)+1)
	voted := false
	for _, voter := range entry.Voters {
		if voter == riderID {
			voted = true
			continue
		}
		next = append(next, voter)
	}
	if !voted {
		next = append(next, riderID)
	}
	entry.Voters = next
	if !voted {
		j.float(i)
	}
	return nil, true, ""
}

// onMove is the "move" command.
func (j *jukebox) onMove(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// Hand-reordering wins over vote order until the next vote — the
	// queue slice IS the order, so there is nothing to re-sort.
	from := j.indexOf(cmd.EntryID)
	if from < 0 {
		return nil, false, ""
	}
	to := min(max(cmd.Index, 0), len(j.state.Queue)-1)
	if to == from {
		return nil, false, ""
	}
	next := make([]protocol.JukeboxEntry, 0, len(j.state.Queue))
	for i, entry := range j.state.Queue {
		if i == from {
			continue
		}
		next = append(next, entry)
	}
	next = append(next, protocol.JukeboxEntry{})
	copy(next[to+1:], next[to:])
	next[to] = j.state.Queue[from]
	j.state.Queue = next
	return nil, true, ""
}

// onPlay is the "play" command.
func (j *jukebox) onPlay(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	if j.state.Current == nil || j.state.Playing {
		return nil, false, ""
	}
	j.state.Playing = true
	j.state.AnchorMs = now.UnixMilli()
	j.runningSince = now.UnixMilli()
	// Said to the channel (#4712): the music starting or stopping under
	// everyone is somebody's doing, and the others read whose.
	return []protocol.ChannelEvent{deckLine("resumed", addedBy, j.state.Current.Title, now)}, true, ""
}

// onPause is the "pause" command.
func (j *jukebox) onPause(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	if j.state.Current == nil || !j.state.Playing {
		return nil, false, ""
	}
	j.state.PositionSec = j.positionAt(now)
	j.playedMs += now.UnixMilli() - j.runningSince
	j.state.Playing = false
	return []protocol.ChannelEvent{deckLine("paused", addedBy, j.state.Current.Title, now)}, true, ""
}

// onSeek is the "seek" command.
func (j *jukebox) onSeek(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// Moving the anchor IS the whole feature (#114): clients converge
	// through the same drift-chase play/pause already use. Works paused
	// too — the playhead moves, the deck stays stopped.
	if j.state.Current == nil {
		return nil, false, ""
	}
	j.state.PositionSec = protocol.ClampSeek(cmd.PositionSec)
	j.state.AnchorMs = now.UnixMilli()
	return nil, true, ""
}

// moved reports whether a skip names a song that is not on the deck any more.
// Two riders press skip on the same song within a second of each other, and
// the second press used to take the next one too, unheard. The index is what
// tells a playlist's tracks apart. A tab from before this names nothing and
// skips whatever plays.
func (j *jukebox) moved(cmd protocol.JukeboxCommand) bool {
	cur := j.state.Current
	return cmd.EntryID != "" && (cur.ID != cmd.EntryID || cur.Index != cmd.Index)
}

// onSkip is the "skip" command.
func (j *jukebox) onSkip(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	if j.state.Current == nil || j.moved(cmd) {
		return nil, false, ""
	}
	skipped := *j.state.Current
	// House radio with songs waiting steps aside for them and comes back
	// after: a skip there is "play my song now", not "radio off".
	if skipped.Radio && len(j.state.Queue) > 0 {
		j.giveWay(now)
		return []protocol.ChannelEvent{nowPlaying(*j.state.Current, now)}, true, ""
	}
	// What left the deck, for the play log (#269, #1432): a library track by
	// id, a video by id and title — a set's current track, never the set.
	// House radio plays nothing the log could name (ADR-0094).
	if !skipped.Radio {
		j.event = &trackEvent{
			trackID: skipped.TrackID, videoID: skipped.VideoID, title: skipped.Title,
			queuedBy: j.owners[skipped.ID], skipped: true,
		}
	}
	// Skipping a track INSIDE a playlist leaves the entry on the deck,
	// so its owner outlives the track — dropping the credit here cost
	// the DJ every track after the first (#467, #615).
	if j.leavingEntry() {
		// A song skipped by mistake comes back with "restore" (#4714),
		// where it was. Inside a playlist Back already steps to it, and
		// house radio has nothing to return to.
		if !skipped.Radio {
			j.pending = &pendingUndo{
				entry: skipped, ownerID: j.owners[skipped.ID],
				positionSec: j.positionAt(now), wasPlaying: j.state.Playing, playID: j.playID(),
				expiresAt: now.Add(undoWindow),
			}
		}
		delete(j.owners, skipped.ID)
	}
	j.advance(now)
	events := []protocol.ChannelEvent{deckLine("skipped", addedBy, skipped.Title, now)}
	if j.state.Current != nil {
		events = append(events, nowPlaying(*j.state.Current, now))
	}
	return events, true, ""
}

// onBack is the "back" command.
func (j *jukebox) onBack(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// The idiom every music player already taught: a little way in, back
	// starts this track over; at its start it steps to the one before.
	// Walking a playlist backwards BY HAND is fine — what never repeats
	// is the auto-advance, which only ever moves forward (#615).
	// Outside a playlist there is nothing before the deck, so back
	// always restarts: stepping across queue entries would mean putting
	// history back at the head, which is its own feature.
	if j.state.Current == nil {
		return nil, false, ""
	}
	if j.positionAt(now)-j.trackStart() > backRestartSec || j.state.Current.Index == 0 {
		j.state.PositionSec = j.trackStart()
		j.state.AnchorMs = now.UnixMilli()
		return nil, true, ""
	}
	j.play(withIndex(*j.state.Current, j.state.Current.Index-1), now)
	return []protocol.ChannelEvent{nowPlaying(*j.state.Current, now)}, true, ""
}

// onSkipPlaylist is the "skipPlaylist" command.
func (j *jukebox) onSkipPlaylist(cmd protocol.JukeboxCommand, riderID, addedBy string, now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// The escape hatch that makes a long playlist safe to queue: one tap
	// drops the rest of it and moves the room on. Every member may —
	// nobody should have to sit through another rider's two hours.
	if j.state.Current == nil || !isPlaylist(*j.state.Current) || j.moved(cmd) {
		return nil, false, ""
	}
	skipped := *j.state.Current
	owner := j.owners[skipped.ID]
	delete(j.owners, skipped.ID)
	j.pending = &pendingUndo{
		entry: skipped, ownerID: owner,
		positionSec: j.positionAt(now), wasPlaying: j.state.Playing, playID: j.playID(),
		expiresAt: now.Add(undoWindow),
	}
	j.remember()
	j.advanceEntry(now)
	line := deckLine("skippedPlaylist", addedBy, skipped.PlaylistTitle, now)
	line.Count = len(skipped.Tracks) - skipped.Index - 1
	events := []protocol.ChannelEvent{line}
	if j.state.Current != nil {
		events = append(events, nowPlaying(*j.state.Current, now))
	}
	return events, true, ""
}

// onEnded is the "ended" command, and — with played false — "unplayable"
// (#2834): a track nobody could play, a removed or non-embeddable video or a
// pool track gone from the library. The deck moves on the same way, but
// nobody heard it, so it is a skip: no DJ credit (docs/SPEC.md, `dj`: a skip
// does not count), and the play log says skipped.
func (j *jukebox) onEnded(cmd protocol.JukeboxCommand, now time.Time, played bool) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	// Every client reports the end; the (video, epoch) pair makes the
	// first report advance and every echo a no-op — a video queued twice
	// used to be eaten by its own echoes (audit #219).
	// A pool track carries no video id (#267), so matching on VideoID
	// alone would compare "" to "" and pass by accident. Both ids are
	// checked: whichever one identifies the entry has to agree.
	if j.state.Current == nil || j.state.Current.VideoID != cmd.VideoID ||
		j.state.Current.TrackID != cmd.TrackID ||
		cmd.AnchorMs != j.state.AnchorMs {
		return nil, false, ""
	}
	// House radio has no end of its own: what a client reports is the end
	// of a record. With songs waiting it steps aside there; with none it
	// plays on. No credit and no play-log line either way (ADR-0094).
	if j.state.Current.Radio {
		if !played || len(j.state.Queue) == 0 {
			return nil, false, ""
		}
		j.giveWay(now)
		return []protocol.ChannelEvent{nowPlaying(*j.state.Current, now)}, true, ""
	}
	// Played through, not skipped: the DJ's credit (#467). The anchor
	// makes the ref unique to this play of this entry. "Played through" is
	// the server's clock, not the report (#2931): a report alone, sent the
	// moment a track was queued, used to earn it.
	if owner := j.owners[j.state.Current.ID]; owner != "" && played && j.timedPlay(now) {
		j.finished = &playedTrack{
			riderID: owner,
			ref:     j.state.Current.ID + "@" + strconv.FormatInt(j.state.AnchorMs, 10),
		}
	}
	j.event = &trackEvent{
		trackID: j.state.Current.TrackID, videoID: j.state.Current.VideoID,
		title: j.state.Current.Title, queuedBy: j.owners[j.state.Current.ID],
		skipped: !played,
	}
	// Every track of a playlist played through is its own credit; the
	// owner only leaves when the ENTRY does (#615).
	if j.leavingEntry() {
		delete(j.owners, j.state.Current.ID)
	}
	j.advance(now)
	if j.state.Current == nil {
		return nil, true, "" // the queue ran dry; silence says that already
	}
	return []protocol.ChannelEvent{nowPlaying(*j.state.Current, now)}, true, ""
}

// onRadioOff is the "radioOff" command: house radio off the deck and out of
// the queue, in one step. A skip no longer does it while songs wait, and one
// "remove" per queued copy ran into the deck's own throttle.
func (j *jukebox) onRadioOff(now time.Time) ([]protocol.ChannelEvent, bool, jukeboxRefusal) {
	if !j.hasRadio() {
		return nil, false, ""
	}
	kept := make([]protocol.JukeboxEntry, 0, len(j.state.Queue))
	for _, entry := range j.state.Queue {
		if entry.Radio {
			delete(j.owners, entry.ID)
			continue
		}
		kept = append(kept, entry)
	}
	j.state.Queue = kept
	if j.state.Current == nil || !j.state.Current.Radio {
		return nil, true, ""
	}
	delete(j.owners, j.state.Current.ID)
	j.advanceEntry(now)
	if j.state.Current == nil {
		return nil, true, ""
	}
	return []protocol.ChannelEvent{nowPlaying(*j.state.Current, now)}, true, ""
}
