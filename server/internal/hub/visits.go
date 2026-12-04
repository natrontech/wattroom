package hub

// Who came and went in a channel: since when each rider has stood in it, and
// who left it in the last day (docs/spec/voice.md). The sidebar's voice rows
// read it as "12m" beside a name and "left 2h" under the names. Memory only,
// like every channel event (WATTROOM.md): a deploy forgets it.
//
// Held by the hub, not the room: an empty channel's room is swept, and "who
// was here" matters most when nobody is. Its lock is a leaf, taken under a
// room's and never the other way round.

import (
	"slices"
	"sync"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

const (
	// How far back a channel remembers who left, and how many it keeps.
	visitMemory = 24 * time.Hour
	visitCap    = 30
)

type visits struct {
	mu sync.Mutex
	// channel → rider → when they arrived.
	since map[string]map[string]time.Time
	// channel → who left, newest first, one line a rider.
	// ponytail: a deleted channel's lines stay until the next deploy; at most
	// visitCap each, so they are not worth a sweep.
	left map[string][]protocol.Departure
}

func newVisits() *visits {
	return &visits{since: map[string]map[string]time.Time{}, left: map[string][]protocol.Departure{}}
}

// arrive is a rider's first socket in the channel. A socket that flapped
// inside the grace window is not an arrival, so the room never calls it then.
func (v *visits) arrive(channel, rider string, at time.Time) {
	if v == nil {
		return
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.since[channel] == nil {
		v.since[channel] = map[string]time.Time{}
	}
	v.since[channel][rider] = at
	// Back again: they are on the list of who is in, not who left.
	v.left[channel] = slices.DeleteFunc(v.left[channel], func(d protocol.Departure) bool { return d.ID == rider })
}

// depart is the leave the channel is told about, once the grace is out.
func (v *visits) depart(channel string, rider protocol.Rider, at time.Time) {
	if v == nil {
		return
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	line := protocol.Departure{ID: rider.ID, Name: rider.Name, Left: at.UnixMilli()}
	if joined, ok := v.since[channel][rider.ID]; ok {
		line.Joined = joined.UnixMilli()
		delete(v.since[channel], rider.ID)
	}
	list := slices.DeleteFunc(v.left[channel], func(d protocol.Departure) bool { return d.ID == rider.ID })
	v.left[channel] = fresh(append([]protocol.Departure{line}, list...), at)
}

// of is when each of riders arrived, in their order (0 for one the log never
// saw arrive), and who left in the last day, newest first.
func (v *visits) of(channel string, riders []string, now time.Time) (since []int64, left []protocol.Departure) {
	if v == nil {
		return nil, nil
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if len(riders) > 0 {
		since = make([]int64, len(riders))
		for i, id := range riders {
			if at, ok := v.since[channel][id]; ok {
				since[i] = at.UnixMilli()
			}
		}
	}
	// Stored back: fresh deletes in place, which leaves the old length behind.
	v.left[channel] = fresh(v.left[channel], now)
	return since, slices.Clone(v.left[channel])
}

// fresh is list without what is older than a day, cut to visitCap.
func fresh(list []protocol.Departure, now time.Time) []protocol.Departure {
	cutoff := now.Add(-visitMemory).UnixMilli()
	list = slices.DeleteFunc(list, func(d protocol.Departure) bool { return d.Left < cutoff })
	return list[:min(len(list), visitCap)]
}
