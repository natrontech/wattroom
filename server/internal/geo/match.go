package geo

import (
	"math"
	"slices"
)

// A recorded track wanders a few metres off the asphalt it was ridden on, so
// a road drawn on it runs through front gardens. The drawn line is moved onto
// the map's own road wherever the track plainly follows one; the ride's
// metres, heights and turns stay the rider's (docs/spec/world.md).
const (
	// stepM is between a place's samples of its road.
	stepM = 10.0
	// matchM is the farthest off a road's line a track still rides it: GPS
	// under trees and between houses strays this far, the next street does not.
	matchM = 22.0
	// sigmaM is how far off a good fix lies.
	sigmaM = 6.0
	// alongCos is the turn a track may hold against the road it rides, 35°.
	alongCos = 0.82
	// offCost is what riding no known road costs a sample, as one 12 m off.
	offCost = 4.0
	// leaveCost is what starting or stopping to follow a road costs.
	leaveCost = 3.0
	// shiftM is how far the track's error moves between two samples.
	shiftM = 2.5
	// bridgeMinM and tunnelMinM are the shortest of each that is drawn: under
	// that a culvert, an underpass.
	bridgeMinM = 12.0
	tunnelMinM = 60.0
	// lostM is the longest a track is taken to be underground between two
	// stretches of tunnel: the signal went, the road did not.
	lostM = 3000.0
)

// way is one of the map's roads inside the corridor.
type way struct {
	line   []pt
	class  class
	bridge bool
	tunnel bool
}

// class is what a road is, by how it is drawn.
type class uint8

const (
	classNone class = iota
	classMotorway
	classMain
	classStreet
	classLane
	classTrack
	classPath
)

// segment is one straight of a way.
type segment struct {
	a, b pt
	way  int
}

// segments are a place's road straights, by the cells they touch: cells as
// wide as what is asked of them, a few at a time.
type segments struct {
	list  []segment
	cell  float64
	cells map[[2]int][]int
}

func newSegments(cell float64) segments { return segments{cell: cell, cells: map[[2]int][]int{}} }

func (s *segments) cellOf(x, z float64) [2]int {
	return [2]int{int(math.Floor(x / s.cell)), int(math.Floor(z / s.cell))}
}

func indexWays(ways []way, keep func(way) bool) segments {
	s := newSegments(50)
	for w, v := range ways {
		if !keep(v) {
			continue
		}
		for i := 1; i < len(v.line); i++ {
			s.add(segment{v.line[i-1], v.line[i], w})
		}
	}
	return s
}

func (s *segments) add(g segment) {
	lo := s.cellOf(min(g.a.x, g.b.x), min(g.a.z, g.b.z))
	hi := s.cellOf(max(g.a.x, g.b.x), max(g.a.z, g.b.z))
	for i := lo[0]; i <= hi[0]; i++ {
		for j := lo[1]; j <= hi[1]; j++ {
			s.cells[[2]int{i, j}] = append(s.cells[[2]int{i, j}], len(s.list))
		}
	}
	s.list = append(s.list, g)
}

// near calls fn with every segment whose cells lie within r of p, each once
// or more.
func (s *segments) near(p pt, r float64, fn func(segment)) {
	lo, hi := s.cellOf(p.x-r, p.z-r), s.cellOf(p.x+r, p.z+r)
	for i := lo[0]; i <= hi[0]; i++ {
		for j := lo[1]; j <= hi[1]; j++ {
			for _, k := range s.cells[[2]int{i, j}] {
				fn(s.list[k])
			}
		}
	}
}

// nearest is the point of a segment closest to p.
func (g segment) nearest(p pt) pt {
	dx, dz := g.b.x-g.a.x, g.b.z-g.a.z
	l := dx*dx + dz*dz
	if l == 0 {
		return g.a
	}
	t := ((p.x-g.a.x)*dx + (p.z-g.a.z)*dz) / l
	return g.a.lerp(g.b, min(1, max(0, t)))
}

// candidate is where one sample may ride: off the track by (x, z), on a way,
// or on none.
type candidate struct {
	off  pt
	way  int
	cost float64
}

const noWay = -1

func candidates(line []pt, i int, segs *segments, ways []way) []candidate {
	p := line[i]
	a, b := line[max(0, i-2)], line[min(len(line)-1, i+2)]
	hx, hz := b.x-a.x, b.z-a.z
	h := math.Hypot(hx, hz)
	best := map[int]candidate{}
	if h > 0 {
		segs.near(p, matchM, func(g segment) {
			sx, sz := g.b.x-g.a.x, g.b.z-g.a.z
			l := math.Hypot(sx, sz)
			if l == 0 || math.Abs(hx*sx+hz*sz)/(h*l) < alongCos {
				return
			}
			q := g.nearest(p)
			d := p.to(q)
			if d > matchM {
				return
			}
			cost := d * d / (sigmaM * sigmaM)
			// Beside a road and its cycle path, the road: a bike computer cannot tell them apart.
			switch ways[g.way].class {
			case classPath:
				cost += 1.5
			case classLane, classTrack:
				cost += 0.5
			case classMotorway:
				return
			}
			if was, ok := best[g.way]; !ok || cost < was.cost {
				best[g.way] = candidate{pt{q.x - p.x, q.z - p.z}, g.way, cost}
			}
		})
	}
	out := []candidate{{way: noWay, cost: offCost}}
	for _, c := range best {
		out = append(out, c)
	}
	return out
}

// matched is a road laid on the map: its line, and what carries it where.
type matched struct {
	line             []pt
	bridges, tunnels [][2]float64
}

// match lays a track on the roads it follows: the cheapest run of candidates
// from end to end, near the track and never jumping from one road to the next.
func match(line []pt, ways []way) matched {
	n := len(line)
	segs := indexWays(ways, func(way) bool { return true })
	type step struct {
		c    []candidate
		cost []float64
		from []int
	}
	steps := make([]step, n)
	for i := range line {
		c := candidates(line, i, &segs, ways)
		// Map order is random: the same track always lands on the same road.
		sortCandidates(c)
		s := step{c: c, cost: make([]float64, len(c)), from: make([]int, len(c))}
		for k, v := range c {
			s.cost[k] = v.cost
			if i == 0 {
				continue
			}
			was := steps[i-1]
			best := math.Inf(1)
			for j, u := range was.c {
				move := 0.0
				switch {
				case (u.way == noWay) != (v.way == noWay):
					move = leaveCost
				case v.way != noWay:
					d := u.off.to(v.off) / shiftM
					move = d * d
				}
				if t := was.cost[j] + move; t < best {
					best, s.from[k] = t, j
				}
			}
			s.cost[k] += best
		}
		steps[i] = s
	}
	picked := make([]candidate, n)
	at := 0
	for k, c := range steps[n-1].cost {
		if c < steps[n-1].cost[at] {
			at = k
		}
	}
	for i := n - 1; i >= 0; i-- {
		picked[i] = steps[i].c[at]
		at = steps[i].from[at]
	}
	var m matched
	m.bridges = spans(picked, func(w int) bool { return ways[w].bridge && !ways[w].tunnel }, bridgeMinM, 0)
	m.tunnels = spans(picked, func(w int) bool { return ways[w].tunnel }, tunnelMinM, lostM)
	off := offsets(picked)
	m.line = make([]pt, n)
	for i, p := range line {
		m.line[i] = pt{p.x + off[i].x, p.z + off[i].z}
	}
	return m
}

func sortCandidates(c []candidate) {
	for i := 2; i < len(c); i++ {
		for k := i; k > 1 && (c[k].cost < c[k-1].cost || c[k].cost == c[k-1].cost && c[k].way < c[k-1].way); k-- {
			c[k], c[k-1] = c[k-1], c[k]
		}
	}
}

// offsets are how far each sample moves: its road's, between two roads the
// way from one to the other, and nothing where no road is near. Eased over
// 30 m either way, so a line never steps sideways and turns a corner round.
func offsets(picked []candidate) []pt {
	n := len(picked)
	const gap = 20 // samples: 200 m off any road is a path of its own
	raw := make([]pt, n)
	last := -1
	for i := 0; i <= n; i++ {
		if i < n && picked[i].way == noWay {
			continue
		}
		for k := last + 1; k < i; k++ {
			var from, to pt
			t := float64(k-last) / float64(i-last)
			if last >= 0 {
				from = picked[last].off
			}
			if i < n {
				to = picked[i].off
			}
			switch {
			case last >= 0 && i < n && i-last <= gap:
				raw[k] = from.lerp(to, t)
			case last >= 0 && k-last < gap/2:
				raw[k] = from.lerp(pt{}, float64(k-last)/(gap/2))
			case i < n && i-k < gap/2:
				raw[k] = to.lerp(pt{}, float64(i-k)/(gap/2))
			}
		}
		if i < n {
			raw[i] = picked[i].off
			last = i
		}
	}
	weights := [...]float64{1, 0.8, 0.45, 0.15}
	out := make([]pt, n)
	for i := range raw {
		var sum pt
		var w float64
		for d := -3; d <= 3; d++ {
			if i+d < 0 || i+d >= n {
				continue
			}
			k := weights[max(d, -d)]
			sum.x += raw[i+d].x * k
			sum.z += raw[i+d].z * k
			w += k
		}
		out[i] = pt{sum.x / w, sum.z / w}
	}
	return out
}

// spans are the stretches, in metres along the line, whose way `is`. A gap
// of a sample or two inside one is the map's seam; one up to lost metres that
// no road explains, both its ends in a span, is a track that lost its signal.
func spans(picked []candidate, is func(way int) bool, least, lost float64) [][2]float64 {
	const seam = 3
	var out [][2]float64
	from, last := -1, -1
	done := func() {
		if from >= 0 && float64(last-from)*stepM >= least {
			out = append(out, [2]float64{float64(from) * stepM, float64(last) * stepM})
		}
		from = -1
	}
	unseen := true
	for i, c := range picked {
		if c.way == noWay || !is(c.way) {
			unseen = unseen && c.way == noWay
			continue
		}
		if from >= 0 && i-last > seam && (!unseen || float64(i-last)*stepM > lost) {
			done()
		}
		if from < 0 {
			from = i
		}
		last, unseen = i, true
	}
	done()
	return out
}

// strung joins lines end to end, whichever way each was drawn, where one runs
// on into the other: the straightest where several meet, none round a corner.
func strung(lines [][]pt) [][]pt {
	// One node of the map, to the tile's own grid.
	const meets, straight = 0.7, 0.8
	key := func(p pt) [2]int { return [2]int{int(math.Floor(p.x / 2)), int(math.Floor(p.z / 2))} }
	type end struct {
		line int
		last bool
	}
	ends := map[[2]int][]end{}
	for i, l := range lines {
		ends[key(l[0])] = append(ends[key(l[0])], end{i, false})
		ends[key(l[len(l)-1])] = append(ends[key(l[len(l)-1])], end{i, true})
	}
	used := make([]bool, len(lines))
	on := func(c []pt) []pt {
		for {
			a, p := c[len(c)-2], c[len(c)-1]
			k := key(p)
			best, next := straight, end{line: -1}
			for di := -1; di <= 1; di++ {
				for dj := -1; dj <= 1; dj++ {
					for _, e := range ends[[2]int{k[0] + di, k[1] + dj}] {
						if used[e.line] {
							continue
						}
						l := lines[e.line]
						q, r := l[0], l[1]
						if e.last {
							q, r = l[len(l)-1], l[len(l)-2]
						}
						if p.to(q) > meets {
							continue
						}
						cos := ((p.x-a.x)*(r.x-q.x) + (p.z-a.z)*(r.z-q.z)) / max(1e-9, a.to(p)*q.to(r))
						if cos > best {
							best, next = cos, e
						}
					}
				}
			}
			if next.line < 0 {
				return c
			}
			used[next.line] = true
			l := lines[next.line]
			for i := 1; i < len(l); i++ {
				if next.last {
					c = append(c, l[len(l)-1-i])
				} else {
					c = append(c, l[i])
				}
			}
		}
	}
	var out [][]pt
	for i, l := range lines {
		if used[i] || len(l) < 2 {
			continue
		}
		used[i] = true
		c := on(append([]pt(nil), l...))
		slices.Reverse(c)
		out = append(out, on(c))
	}
	return out
}
