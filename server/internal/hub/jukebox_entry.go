package hub

import (
	"regexp"
	"strconv"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/textx"
)

// What a queue entry IS, and what a paste is allowed to turn into one. The
// deck's own behaviour — the playhead, the commands, walking a playlist —
// stays in jukebox.go; this file is the shape of the thing being played.

// A queued playlist holds at most as much as the whole queue does (#615) —
// past fifty it stops being a set somebody chose and starts being a channel
// dump, and the client only resolves that far anyway.
const maxPlaylistTracks = 50

// Tracks across the whole queue, playlists counted by their contents. The
// entry cap alone bounds nothing once one entry can hold fifty videos.
const maxQueuedTracks = 200

var videoIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

// Playlist ids are not one fixed width (PL…, UU…, OL… all differ), so the
// server checks the SHAPE and leaves the vocabulary to the client — the same
// split room icons already use. Refusing endless radio mixes and private
// lists is a message the paster must read, which makes it the client's job.
var playlistIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{2,64}$`)

// A pool track is addressed by its uuid (#267). Shape only, like every other
// id here: whether the row exists is the audio endpoint's answer, and the hub
// deliberately never reaches for the database (server/AGENTS.md).
//
// The dashes are positional rather than "36 characters of hex and hyphen" —
// the loose version accepts 36 a's, which is not an id anything can serve.
var trackIDPattern = regexp.MustCompile(
	`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`,
)

// ValidVideoID and ValidYouTubePlaylistID are exported so the playlists
// package (#627) can reject an unsaveable track at write time — the same
// shape check a live "add" applies, so a saved entry is never a promise the
// live queue later refuses to keep.
func ValidVideoID(s string) bool           { return videoIDPattern.MatchString(s) }
func ValidYouTubePlaylistID(s string) bool { return playlistIDPattern.MatchString(s) }

// MaxPlaylistTracks bounds one queued-whole YouTube playlist (#615) —
// exported so a playlist saved offline is capped the same as a live paste.
const MaxPlaylistTracks = maxPlaylistTracks

// isPlaylist: an entry is a playlist exactly when it carries tracks. There is
// no second flag to keep in sync with the list it describes.
func isPlaylist(e protocol.JukeboxEntry) bool { return len(e.Tracks) > 0 }

// newEntry validates one "add" into the entry it earns — a single video, or a
// whole playlist as ONE entry. A playlist taking one queue slot is the point:
// fifty flattened tracks would own the room's fifty and leave the vote order
// describing one rider's taste (#615).
type jukeboxRefusal string

const (
	refusalQueueFull       jukeboxRefusal = "queue_full"
	refusalTrackCap        jukeboxRefusal = "track_cap"
	refusalInvalidVideo    jukeboxRefusal = "invalid_video"
	refusalInvalidPlaylist jukeboxRefusal = "invalid_playlist"
	refusalPlaylistLarge   jukeboxRefusal = "playlist_too_large"
	refusalInvalidTrack    jukeboxRefusal = "invalid_playlist_track"
	refusalInvalidTrackID  jukeboxRefusal = "invalid_track"
)

// code is the refusal as errors.md's closed set says it: what the rider has
// to do about it, not which branch of newEntry returned. The caller namespaces
// it with the surface ("jukebox_validation_error") so the client lands it on
// the deck; message() stays the human half. A full queue and a track cap are
// rate_limited and not conflict, for the same reason a 503 is: the rider's
// move is to wait and try again, and nothing about their paste was wrong.
func (r jukeboxRefusal) code() string {
	switch r {
	case refusalQueueFull, refusalTrackCap:
		return "rate_limited"
	default:
		return "validation_error"
	}
}

func (r jukeboxRefusal) message() string {
	switch r {
	case refusalQueueFull:
		return "The jukebox queue is full — remove a track or wait for one to finish, then try again."
	case refusalTrackCap:
		return "The jukebox has reached its track limit — remove a track or wait for one to finish, then try again."
	case refusalInvalidVideo:
		return "That video link is not playable here — paste a YouTube video link and try again."
	case refusalInvalidPlaylist:
		return "That playlist link is not valid — paste a YouTube playlist link and try again."
	case refusalPlaylistLarge:
		return "That playlist is too large — choose a shorter playlist and try again."
	case refusalInvalidTrack:
		return "That playlist contains a video this jukebox cannot play — choose another playlist or video."
	case refusalInvalidTrackID:
		return "That track is not in your library — pick it from the Music page and try again."
	default:
		return "That track could not be added — check the link and try again."
	}
}

func (j *jukebox) newEntry(cmd protocol.JukeboxCommand, addedBy string) (protocol.JukeboxEntry, bool, jukeboxRefusal) {
	if len(j.state.Queue) >= maxQueue {
		return protocol.JukeboxEntry{}, false, refusalQueueFull
	}
	j.nextID++
	entry := protocol.JukeboxEntry{ID: strconv.Itoa(j.nextID), AddedBy: addedBy}

	if len(cmd.Tracks) > 0 {
		if !playlistIDPattern.MatchString(cmd.PlaylistID) {
			return protocol.JukeboxEntry{}, false, refusalInvalidPlaylist
		}
		if len(cmd.Tracks) > maxPlaylistTracks {
			return protocol.JukeboxEntry{}, false, refusalPlaylistLarge
		}
		if j.queuedTracks()+len(cmd.Tracks) > maxQueuedTracks {
			return protocol.JukeboxEntry{}, false, refusalTrackCap
		}
		tracks := make([]protocol.JukeboxTrack, 0, len(cmd.Tracks))
		for _, t := range cmd.Tracks {
			// One bad id fails the paste rather than silently thinning the
			// set — a playlist missing track 7 for no stated reason is the
			// kind of thing nobody ever debugs.
			if !videoIDPattern.MatchString(t.VideoID) {
				return protocol.JukeboxEntry{}, false, refusalInvalidTrack
			}
			tracks = append(tracks, protocol.JukeboxTrack{VideoID: t.VideoID, Title: textx.Clip(t.Title, 200)})
		}
		entry.PlaylistID = cmd.PlaylistID
		entry.PlaylistTitle = textx.Clip(cmd.PlaylistTitle, 200)
		entry.Tracks = tracks
		// The deck reads VideoID/Title, never Tracks[Index] — one place
		// answers "what is on the deck", for a playlist as for a video. A
		// ?t= is not carried over: it belongs to the single video somebody
		// pasted, and track four of a set was never the good part of one.
		entry.VideoID, entry.Title = tracks[0].VideoID, tracks[0].Title
		return entry, true, ""
	}

	// House radio (ADR-0094): nothing to validate but the queue's room, and
	// one entry like any track.
	if cmd.Radio {
		if j.queuedTracks() >= maxQueuedTracks {
			return protocol.JukeboxEntry{}, false, refusalTrackCap
		}
		entry.Radio, entry.Title = true, protocol.HouseRadioTitle
		return entry, true, ""
	}

	// A track from the pool (#267, ADR-0015). Checked before the video
	// branch because such an entry carries no VideoID at all, and the
	// server still knows nothing about the audio — it holds an id the
	// client fetches, exactly as it holds a YouTube id it cannot play.
	if cmd.TrackID != "" {
		if !trackIDPattern.MatchString(cmd.TrackID) {
			return protocol.JukeboxEntry{}, false, refusalInvalidTrackID
		}
		if j.queuedTracks() >= maxQueuedTracks {
			return protocol.JukeboxEntry{}, false, refusalTrackCap
		}
		entry.TrackID = cmd.TrackID
		entry.Title = textx.Clip(cmd.Title, 200)
		entry.Artist = textx.Clip(cmd.Artist, 200)
		entry.StartSec = protocol.ClampSeek(cmd.PositionSec)
		// Display only (#1431): the tracks table caps bpm at 399, and a
		// value outside that is a client guessing, not a tag.
		if cmd.Bpm > 0 && cmd.Bpm < 400 {
			entry.Bpm = cmd.Bpm
		}
		// The length the server measured at upload (#1509), bounded like a
		// seek: past six hours it is a client guessing, not a track.
		if cmd.DurationMs > 0 && cmd.DurationMs <= protocol.MaxSeekSeconds*1000 {
			entry.DurationMs = cmd.DurationMs
		}
		return entry, true, ""
	}

	if !videoIDPattern.MatchString(cmd.VideoID) {
		return protocol.JukeboxEntry{}, false, refusalInvalidVideo
	}
	if j.queuedTracks() >= maxQueuedTracks {
		return protocol.JukeboxEntry{}, false, refusalTrackCap
	}
	entry.VideoID, entry.Title = cmd.VideoID, textx.Clip(cmd.Title, 200)
	entry.StartSec = protocol.ClampSeek(cmd.PositionSec)
	return entry, true, ""
}

// queuedTracks counts what the queue actually holds — a playlist by its
// contents, everything else as one.
func (j *jukebox) queuedTracks() int {
	n := 0
	for _, entry := range j.state.Queue {
		n += max(len(entry.Tracks), 1)
	}
	return n
}

// leavingEntry: whether the next advance leaves the current entry behind,
// rather than stepping to another track inside it.
func (j *jukebox) leavingEntry() bool {
	cur := j.state.Current
	return cur == nil || cur.Index+1 >= len(cur.Tracks)
}

// trackStart is where the track on the deck begins. A ?t= paste moves the
// whole room to the good part; inside a playlist every track starts at 0.
func (j *jukebox) trackStart() float64 {
	if cur := j.state.Current; cur != nil && !isPlaylist(*cur) {
		return cur.StartSec
	}
	return 0
}

// withIndex is the entry pointed at track i, as a NEW value. Stepping through
// a playlist has to build a fresh entry rather than move the index on the one
// already on the deck: snapshot() hands Current out BY POINTER and the caller
// marshals it outside the room lock, so an entry is immutable the moment it
// reaches the deck (the same rule the Queue clone enforces, audit #219).
// VideoID/Title come along, because they are what every client path reads to
// learn what is playing — which is why a playlist needed no branch in any.
func withIndex(entry protocol.JukeboxEntry, i int) protocol.JukeboxEntry {
	if i < 0 || i >= len(entry.Tracks) {
		return entry
	}
	entry.Index = i
	entry.VideoID, entry.Title = entry.Tracks[i].VideoID, entry.Tracks[i].Title
	// Only the pasted single video carries a ?t=; track four was never the
	// good part of anything.
	entry.StartSec = 0
	return entry
}

// hasRadio reports whether house radio is on the deck or in the queue.
func (j *jukebox) hasRadio() bool {
	if j.state.Current != nil && j.state.Current.Radio {
		return true
	}
	for _, entry := range j.state.Queue {
		if entry.Radio {
			return true
		}
	}
	return false
}

// enqueue puts an entry at the end of the queue, ahead of house radio when
// that is what waits last: house radio is what plays when nothing else is
// asked for, so a song queued later still comes before it.
func (j *jukebox) enqueue(entry protocol.JukeboxEntry) {
	last := len(j.state.Queue) - 1
	if entry.Radio || last < 0 || !j.state.Queue[last].Radio {
		j.state.Queue = append(j.state.Queue, entry)
		return
	}
	// Rebuilt, never mutated in place: a snapshot may share the old array.
	next := make([]protocol.JukeboxEntry, 0, len(j.state.Queue)+1)
	next = append(next, j.state.Queue[:last]...)
	next = append(next, entry, j.state.Queue[last])
	j.state.Queue = next
}

// giveWay takes house radio off the deck for the next thing in the queue and
// puts it back at the queue's end, so it returns when the songs are through.
// The caller has checked that house radio is on and the queue is not empty.
func (j *jukebox) giveWay(now time.Time) {
	radio := *j.state.Current
	next := j.state.Queue[0]
	rest := make([]protocol.JukeboxEntry, 0, len(j.state.Queue))
	rest = append(rest, j.state.Queue[1:]...)
	if !next.Radio {
		rest = append(rest, radio)
	}
	j.state.Queue = rest
	j.play(next, now)
}
