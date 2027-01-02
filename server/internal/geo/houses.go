package geo

import (
	"math"
	"sort"
)

// houseKind is how a building is drawn: $lib/world/real/data.ts HOUSES.
type houseKind uint8

const (
	kindShed houseKind = iota
	kindHouse
	kindBarn
	kindFlats
	kindHall
	kindChurch
)

// house is a building as one box: its middle, its size along and across its
// ridge, the way the ridge runs and how high its walls stand.
type house struct {
	at            pt
	long, wide    float64
	turn          float64 // radians from east towards south, 0 to π
	high          float64
	kind          houseKind
	id            uint64
	footprintArea float64
}

const (
	// leastHouseM2 is a bike shed: under it nothing is drawn.
	leastHouseM2 = 12.0
	// fillLeast is how much of its box a footprint fills before it is cut in two.
	fillLeast = 0.8
	// cutsMost boxes stand for one building at the most: 2² of them.
	cutsMost = 2
)

// boxes stands a footprint up as the fewest boxes that fit it: one for most
// houses, two for an L, never more than four.
func boxes(ring []pt) []house {
	if len(ring) < 3 || math.Abs(ringArea(ring)) < leastHouseM2 {
		return nil
	}
	turn := ridge(ring)
	s, c := math.Sincos(turn)
	// Turned so its walls run along the axes, cut, and turned back.
	flat := make([]pt, len(ring))
	for i, p := range ring {
		flat[i] = pt{p.x*c + p.z*s, -p.x*s + p.z*c}
	}
	var out []house
	var cut func(r []pt, left int)
	cut = func(r []pt, left int) {
		area := math.Abs(ringArea(r))
		if len(r) < 3 || area < leastHouseM2 {
			return
		}
		lo, hi := bounds(r)
		box := (hi.x - lo.x) * (hi.z - lo.z)
		if area < fillLeast*box && left > 0 {
			if a, b, ok := bestCut(r); ok {
				cut(a, left-1)
				cut(b, left-1)
				return
			}
		}
		h := house{
			long: hi.x - lo.x, wide: hi.z - lo.z, turn: turn, footprintArea: area,
		}
		m := pt{(lo.x + hi.x) / 2, (lo.z + hi.z) / 2}
		h.at = pt{m.x*c - m.z*s, m.x*s + m.z*c}
		// A round or ragged footprint stands as a box of its own area.
		if fill := area / box; fill < fillLeast {
			k := math.Sqrt(fill / fillLeast)
			h.long, h.wide = h.long*k, h.wide*k
		}
		if h.wide > h.long {
			h.long, h.wide = h.wide, h.long
			h.turn = math.Mod(h.turn+math.Pi/2, math.Pi)
		}
		if h.wide >= 1.5 {
			out = append(out, h)
		}
	}
	cut(flat, cutsMost)
	return out
}

func bounds(r []pt) (lo, hi pt) {
	lo, hi = pt{math.Inf(1), math.Inf(1)}, pt{math.Inf(-1), math.Inf(-1)}
	for _, p := range r {
		lo = pt{min(lo.x, p.x), min(lo.z, p.z)}
		hi = pt{max(hi.x, p.x), max(hi.z, p.z)}
	}
	return lo, hi
}

// ridge is the way a footprint's walls run, 0 to π: the turn of the smallest
// box round it, which always lies along one of its hull's own sides.
func ridge(ring []pt) float64 {
	h := hull(ring)
	best, turn := math.Inf(1), 0.0
	for i, a := range h {
		b := h[(i+1)%len(h)]
		t := math.Atan2(b.z-a.z, b.x-a.x)
		s, c := math.Sincos(t)
		lo, hi := pt{math.Inf(1), math.Inf(1)}, pt{math.Inf(-1), math.Inf(-1)}
		for _, p := range h {
			u, v := p.x*c+p.z*s, -p.x*s+p.z*c
			lo, hi = pt{min(lo.x, u), min(lo.z, v)}, pt{max(hi.x, u), max(hi.z, v)}
		}
		if area := (hi.x - lo.x) * (hi.z - lo.z); area < best-1e-9 {
			best, turn = area, t
		}
	}
	return math.Mod(turn+2*math.Pi, math.Pi)
}

// hull is the convex outline of some points, Andrew's monotone chain.
func hull(pts []pt) []pt {
	p := append([]pt(nil), pts...)
	sort.Slice(p, func(i, j int) bool { return p[i].x < p[j].x || p[i].x == p[j].x && p[i].z < p[j].z })
	if len(p) < 3 {
		return p
	}
	cross := func(o, a, b pt) float64 { return (a.x-o.x)*(b.z-o.z) - (a.z-o.z)*(b.x-o.x) }
	half := func(p []pt) []pt {
		var h []pt
		for _, q := range p {
			for len(h) >= 2 && cross(h[len(h)-2], h[len(h)-1], q) <= 0 {
				h = h[:len(h)-1]
			}
			h = append(h, q)
		}
		return h[:len(h)-1]
	}
	lower := half(p)
	for i, j := 0, len(p)-1; i < j; i, j = i+1, j-1 {
		p[i], p[j] = p[j], p[i]
	}
	return append(lower, half(p)...)
}

// bestCut splits a footprint at the corner, along either wall, whose two
// halves fill their own boxes best; ok is false where no cut helps.
func bestCut(r []pt) (a, b []pt, ok bool) {
	lo, hi := bounds(r)
	whole := (hi.x - lo.x) * (hi.z - lo.z)
	best := whole * 0.93
	for _, p := range r {
		for axis := range 2 {
			at := p.x
			from, to := lo.x, hi.x
			if axis == 1 {
				at, from, to = p.z, lo.z, hi.z
			}
			// Each half a room deep at the least.
			if at-from < 2.5 || to-at < 2.5 {
				continue
			}
			x, y := clip(r, axis, at, true), clip(r, axis, at, false)
			if len(x) < 3 || len(y) < 3 {
				continue
			}
			l1, h1 := bounds(x)
			l2, h2 := bounds(y)
			if area := (h1.x-l1.x)*(h1.z-l1.z) + (h2.x-l2.x)*(h2.z-l2.z); area < best {
				best, a, b, ok = area, x, y, true
			}
		}
	}
	return a, b, ok
}

// clip keeps the side of a ring under (or over) a line along an axis.
func clip(r []pt, axis int, at float64, under bool) []pt {
	get := func(p pt) float64 {
		if axis == 1 {
			return p.z
		}
		return p.x
	}
	in := func(p pt) bool { return (get(p) <= at) == under || get(p) == at }
	var out []pt
	for i, p := range r {
		q := r[(i+1)%len(r)]
		if in(p) {
			out = append(out, p)
		}
		if in(p) != in(q) {
			out = append(out, p.lerp(q, (at-get(p))/(get(q)-get(p))))
		}
	}
	return out
}

// apart drops every box that stands mostly inside a larger one: a building
// mapped twice, or a part of one beside its whole. Two walls in one place
// would be drawn through each other.
func apart(all []house) []house {
	const cell = 32.0
	order := make([]int, len(all))
	for i := range order {
		order[i] = i
	}
	sort.SliceStable(order, func(i, j int) bool {
		a, b := all[order[i]], all[order[j]]
		return a.long*a.wide > b.long*b.wide
	})
	kept := map[[2]int][]int{}
	drop := make([]bool, len(all))
	for _, i := range order {
		h := all[i]
		s, c := math.Sincos(h.turn)
		in := map[int]int{}
		for _, u := range []float64{-0.4, 0, 0.4} {
			for _, v := range []float64{-0.4, 0, 0.4} {
				p := pt{h.at.x + u*h.long*c - v*h.wide*s, h.at.z + u*h.long*s + v*h.wide*c}
				for _, k := range kept[[2]int{int(math.Floor(p.x / cell)), int(math.Floor(p.z / cell))}] {
					if all[k].holds(p) {
						in[k]++
					}
				}
			}
		}
		for _, n := range in {
			drop[i] = drop[i] || n > 4
		}
		if drop[i] {
			continue
		}
		r := math.Hypot(h.long, h.wide) / 2
		for x := math.Floor((h.at.x - r) / cell); x*cell <= h.at.x+r; x++ {
			for z := math.Floor((h.at.z - r) / cell); z*cell <= h.at.z+r; z++ {
				k := [2]int{int(x), int(z)}
				kept[k] = append(kept[k], i)
			}
		}
	}
	out := all[:0]
	for i, h := range all {
		if !drop[i] {
			out = append(out, h)
		}
	}
	return out
}

// holds is whether p lies within the box's walls.
func (h house) holds(p pt) bool {
	s, c := math.Sincos(h.turn)
	x, z := p.x-h.at.x, p.z-h.at.z
	return math.Abs(x*c+z*s) <= h.long/2 && math.Abs(z*c-x*s) <= h.wide/2
}

// finish gives a building its kind and height from the map's own, where it
// has one, and from its size and what lies round it where it has not.
func (h *house) finish(tagged float64, round cover, area float64, church bool) {
	// The same house is the same height on every ride.
	vary := float64(h.id*2654435761%1000) / 1000
	switch {
	case church:
		h.kind, h.high = kindChurch, 8
	case area < 45:
		h.kind, h.high = kindShed, 2.5+0.6*vary
	case round == coverTown && area > 700, area > 1500:
		h.kind, h.high = kindHall, 7+4*vary
	case round == coverTown && area > 260:
		h.kind, h.high = kindFlats, 9+5*vary
	case round != coverTown && area > 220:
		h.kind, h.high = kindBarn, 5+1.5*vary
	default:
		h.kind, h.high = kindHouse, 5.2+1.4*vary
	}
	if tagged <= 0 || church {
		return
	}
	// The map's height is to the ridge, a pitched roof's walls stop under it.
	tagged = min(tagged, 80)
	if h.kind == kindHouse && tagged > 13 || h.kind == kindBarn && tagged > 14 {
		h.kind = kindFlats
	}
	h.high = max(2, tagged)
	if h.kind == kindHouse || h.kind == kindBarn || h.kind == kindShed {
		h.high = max(2, tagged*0.68)
	}
}
