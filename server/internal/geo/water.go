package geo

import (
	"math"
	"sort"
)

// lake is standing water: a level, its shore and the islands in it.
type lake struct {
	level   float64
	shore   []pt
	islands [][]pt
}

// run is running water, down its middle the way it flows. A river's levels
// are the survey's; a stream's the client lays on the ground it runs down.
type run struct {
	course []pt
	wide   []float64
	levels []float64
}

const (
	leastLakeM2 = 600.0
	lakeCellM   = 10.0
	// lakeCells is the most cells one lake is drawn from: a bigger one is drawn coarser.
	lakeCells = 2_000_000
	// The far land's lakes are told from this size on, from cells this coarse, and its rivers' cover from this width.
	leastFarM2    = 5000.0
	farCellM      = 25.0
	leastFarWideM = 12.0
	// A bed falls from the shore by this much a metre, to this deep, and the
	// land stands this far over the water: $lib/world/designed.ts LAKE_BED, FREEBOARD_M.
	lakeBed   = 0.3
	lakeDeepM = 25.0
	freeM     = 0.5
	// shoreM is how far out the land is held over the water.
	shoreM = 60.0
)

// lattice is a field of values on a grid of its own.
type lattice struct {
	x0, z0, cell float64
	nx, nz       int
	v            []float32
}

func (l *lattice) node(i, j int) pt {
	return pt{l.x0 + (float64(i)+0.5)*l.cell, l.z0 + (float64(j)+0.5)*l.cell}
}

// wetness is how much of each cell the rings cover, 0 to 1, four rows of it
// measured: what lets a shore run between the cells and not round them.
func wetness(pieces [][][]pt, least float64, shows func(pt) bool) *lattice {
	lo, hi := pt{math.Inf(1), math.Inf(1)}, pt{math.Inf(-1), math.Inf(-1)}
	for _, rings := range pieces {
		l, h := bounds(rings[0])
		lo, hi = pt{min(lo.x, l.x), min(lo.z, l.z)}, pt{max(hi.x, h.x), max(hi.z, h.z)}
	}
	cell := max(least, math.Sqrt((hi.x-lo.x)*(hi.z-lo.z)/lakeCells))
	// Two cells of dry land all round, so every shore closes.
	l := &lattice{cell: cell, x0: math.Floor(lo.x/cell-2) * cell, z0: math.Floor(lo.z/cell-2) * cell}
	l.nx, l.nz = int((hi.x-l.x0)/cell)+3, int((hi.z-l.z0)/cell)+3
	l.v = make([]float32, l.nx*l.nz)
	const sub = 4
	for _, rings := range pieces {
		moved := make([][]pt, len(rings))
		for k, r := range rings {
			moved[k] = make([]pt, len(r))
			for i, p := range r {
				moved[k][i] = pt{(p.x - l.x0) * sub / cell, (p.z - l.z0) * sub / cell}
			}
		}
		scan(moved, 1, func(j, i0, i1 int) {
			if j < 0 || j >= l.nz*sub {
				return
			}
			for i := max(i0, 0); i < min(i1, l.nx*sub); i++ {
				l.v[j/sub*l.nx+i/sub] += 1.0 / (sub * sub)
			}
		})
	}
	// The shore runs along a kept-back cell's edge, and a big lake's cells lie across the edges of the blocks: to its corners.
	hidden := func(p pt) bool {
		if cell == least {
			return !shows(p)
		}
		d := cell / 2
		return !shows(pt{p.x - d, p.z - d}) || !shows(pt{p.x + d, p.z - d}) ||
			!shows(pt{p.x - d, p.z + d}) || !shows(pt{p.x + d, p.z + d})
	}
	for j := range l.nz {
		for i := range l.nx {
			// Two tiles' pieces overlap by a hand's width: full is full.
			v := min(1, l.v[j*l.nx+i])
			if v > 0 && hidden(l.node(i, j)) {
				v = 0
			}
			l.v[j*l.nx+i] = v
		}
	}
	return l
}

// shores are the lines along which a field crosses a half, each a closed
// ring with the wet side on one hand: outer shores turn one way, islands the other.
func (l *lattice) shores() [][]pt {
	type edge struct {
		i, j int
		down bool
	}
	next := map[edge]edge{}
	at := func(i, j int) float64 { return float64(l.v[j*l.nx+i]) }
	for j := range l.nz - 1 {
		for i := range l.nx - 1 {
			a, b, c, d := at(i, j), at(i+1, j), at(i+1, j+1), at(i, j+1)
			n := 0
			for k, v := range [4]float64{a, b, c, d} {
				if v > 0.5 {
					n |= 1 << k
				}
			}
			top, right := edge{i, j, false}, edge{i + 1, j, true}
			bottom, left := edge{i, j + 1, false}, edge{i, j, true}
			switch n {
			case 1:
				next[left] = top
			case 2:
				next[top] = right
			case 3:
				next[left] = right
			case 4:
				next[right] = bottom
			case 5:
				if a+b+c+d > 2 {
					next[left], next[right] = bottom, top
				} else {
					next[left], next[right] = top, bottom
				}
			case 6:
				next[top] = bottom
			case 7:
				next[left] = bottom
			case 8:
				next[bottom] = left
			case 9:
				next[bottom] = top
			case 10:
				if a+b+c+d > 2 {
					next[top], next[bottom] = left, right
				} else {
					next[top], next[bottom] = right, left
				}
			case 11:
				next[bottom] = right
			case 12:
				next[right] = left
			case 13:
				next[right] = top
			case 14:
				next[top] = left
			}
		}
	}
	point := func(e edge) pt {
		p, q := l.node(e.i, e.j), l.node(e.i+1, e.j)
		v, w := at(e.i, e.j), 0.0
		if e.down {
			q = l.node(e.i, e.j+1)
			w = at(e.i, e.j+1)
		} else {
			w = at(e.i+1, e.j)
		}
		return p.lerp(q, min(1, max(0, (0.5-v)/(w-v))))
	}
	starts := make([]edge, 0, len(next))
	for e := range next {
		starts = append(starts, e)
	}
	sort.Slice(starts, func(a, b int) bool {
		p, q := starts[a], starts[b]
		if p.j != q.j {
			return p.j < q.j
		}
		if p.i != q.i {
			return p.i < q.i
		}
		return p.down && !q.down
	})
	var out [][]pt
	for _, s := range starts {
		var ring []pt
		for e, ok := s, true; ok; {
			n, has := next[e]
			if !has {
				break
			}
			ring = append(ring, point(e))
			delete(next, e)
			e, ok = n, n != s
		}
		if len(ring) >= 4 {
			out = append(out, ring)
		}
	}
	return out
}

// toShore is each cell's distance to the shore in metres, out to a little
// past shoreM and lakeDeepM's: two sweeps of a chamfer, a few percent off.
func (l *lattice) toShore() []float32 {
	d := make([]float32, len(l.v))
	wet := func(k int) bool { return l.v[k] > 0.5 }
	const far = 1e6
	for j := range l.nz {
		for i := range l.nx {
			k := j*l.nx + i
			d[k] = far
			for _, n := range [4][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}} {
				x, z := i+n[0], j+n[1]
				if x >= 0 && z >= 0 && x < l.nx && z < l.nz && wet(k) != wet(z*l.nx+x) {
					d[k] = float32(l.cell / 2)
				}
			}
		}
	}
	a, b := float32(l.cell), float32(l.cell*math.Sqrt2)
	relax := func(i, j, x, z int, by float32) {
		if x >= 0 && z >= 0 && x < l.nx && z < l.nz {
			d[j*l.nx+i] = min(d[j*l.nx+i], d[z*l.nx+x]+by)
		}
	}
	for j := range l.nz {
		for i := range l.nx {
			relax(i, j, i-1, j, a)
			relax(i, j, i, j-1, a)
			relax(i, j, i-1, j-1, b)
			relax(i, j, i+1, j-1, b)
		}
	}
	for j := l.nz - 1; j >= 0; j-- {
		for i := l.nx - 1; i >= 0; i-- {
			relax(i, j, i+1, j, a)
			relax(i, j, i, j+1, a)
			relax(i, j, i+1, j+1, b)
			relax(i, j, i-1, j+1, b)
		}
	}
	return d
}

// lay digs a lake into the ground: its bed from the shore down, and the land
// beside it held over the water.
func (l *lattice) lay(s *sheet, level float64) {
	d := l.toShore()
	step := s.side / float64(s.h)
	hi := l.node(l.nx-1, l.nz-1)
	for _, b := range s.order {
		g := s.height[b]
		x0, z0 := float64(b[0])*s.side, float64(b[1])*s.side
		if g == nil || x0 > hi.x || z0 > hi.z || x0+s.side < l.x0 || z0+s.side < l.z0 {
			continue
		}
		for j := range s.h {
			for i := range s.h {
				u := int(math.Floor((x0 + float64(i)*step - l.x0) / l.cell))
				v := int(math.Floor((z0 + float64(j)*step - l.z0) / l.cell))
				if u < 0 || v < 0 || u >= l.nx || v >= l.nz {
					continue
				}
				off := float64(d[v*l.nx+u])
				h := &g[j*s.h+i]
				if l.v[v*l.nx+u] > 0.5 {
					*h = level - min(lakeDeepM, freeM+lakeBed*off)
				} else if off < shoreM {
					// Let go of with distance: below a dam the land is its own again.
					k := 1 - off/shoreM
					*h += (max(*h, level+freeM+0.02*off) - *h) * k * (2 - k)
				}
			}
		}
	}
}

// thin drops the points of a line that lie within tol of the line without them.
func thin(p []pt, tol float64) []pt {
	if len(p) < 3 {
		return p
	}
	keep := make([]bool, len(p))
	keep[0], keep[len(p)-1] = true, true
	type part struct{ a, b int }
	for todo := []part{{0, len(p) - 1}}; len(todo) > 0; {
		t := todo[len(todo)-1]
		todo = todo[:len(todo)-1]
		best, at := tol, -1
		g := segment{a: p[t.a], b: p[t.b]}
		for i := t.a + 1; i < t.b; i++ {
			if d := p[i].to(g.nearest(p[i])); d > best {
				best, at = d, i
			}
		}
		if at >= 0 {
			keep[at] = true
			todo = append(todo, part{t.a, at}, part{at, t.b})
		}
	}
	out := p[:0:0]
	for i, k := range keep {
		if k {
			out = append(out, p[i])
		}
	}
	return out
}

func thinRing(r []pt, tol float64) []pt {
	// From two opposite corners: a ring thinned from one point collapses onto it.
	h := len(r) / 2
	a := thin(append([]pt(nil), r[:h+1]...), tol)
	b := thin(append(append([]pt(nil), r[h:]...), r[0]), tol)
	return append(a[:len(a)-1], b[:len(b)-1]...)
}

func inRing(r []pt, p pt) bool {
	in := false
	for i, a := range r {
		b := r[(i+1)%len(r)]
		if (a.z > p.z) != (b.z > p.z) && p.x < a.x+(b.x-a.x)*(p.z-a.z)/(b.z-a.z) {
			in = !in
		}
	}
	return in
}

// outlines sorts a lake's rings into shores, each with its own islands.
func outlines(rings [][]pt, tol float64) []lake {
	var out []lake
	var holes [][]pt
	sign := 0.0
	// The biggest ring is a shore: whichever way it turns, shores do.
	for _, r := range rings {
		if a := ringArea(r); math.Abs(a) > math.Abs(sign) {
			sign = a
		}
	}
	for _, r := range rings {
		a := ringArea(r)
		switch {
		case math.Abs(a) < leastLakeM2/2:
		case (a > 0) == (sign > 0):
			if r = thinRing(r, tol); len(r) >= 4 {
				out = append(out, lake{shore: r})
			}
		default:
			if r = thinRing(r, tol); len(r) >= 4 {
				holes = append(holes, r)
			}
		}
	}
	for _, h := range holes {
		for i := range out {
			if inRing(out[i].shore, h[0]) {
				out[i].islands = append(out[i].islands, h)
				break
			}
		}
	}
	return out
}

// join strings lines that meet end to end, the way they flow, into courses:
// one tile's piece onto the next's, one way of the map onto the one after it.
func join(lines [][]pt) [][]pt {
	const meets = 2.5
	key := func(p pt) [2]int { return [2]int{int(math.Floor(p.x / 5)), int(math.Floor(p.z / 5))} }
	starts := map[[2]int][]int{}
	for i, l := range lines {
		starts[key(l[0])] = append(starts[key(l[0])], i)
	}
	after := make([]int, len(lines))
	fed := make([]bool, len(lines))
	for i, l := range lines {
		after[i] = -1
		end := l[len(l)-1]
		k := key(end)
		best := meets
		for di := -1; di <= 1; di++ {
			for dj := -1; dj <= 1; dj++ {
				for _, n := range starts[[2]int{k[0] + di, k[1] + dj}] {
					if d := end.to(lines[n][0]); n != i && !fed[n] && d < best {
						best, after[i] = d, n
					}
				}
			}
		}
		if after[i] >= 0 {
			fed[after[i]] = true
		}
	}
	used := make([]bool, len(lines))
	var out [][]pt
	follow := func(i int) {
		var c []pt
		for ; i >= 0 && !used[i]; i = after[i] {
			used[i] = true
			l := lines[i]
			if len(c) > 0 {
				l = l[1:]
			}
			c = append(c, l...)
		}
		if len(c) >= 2 {
			out = append(out, c)
		}
	}
	for i := range lines {
		if !fed[i] {
			follow(i)
		}
	}
	// A moat goes round: what is left has no first.
	for i := range lines {
		if !used[i] {
			follow(i)
		}
	}
	return out
}

// walk is a line sampled every step metres, its last point kept.
func walk(l []pt, step float64) []pt {
	out := []pt{l[0]}
	carry := 0.0
	for i := 1; i < len(l); i++ {
		d := l[i-1].to(l[i])
		if d == 0 {
			continue
		}
		at := step - carry
		for ; at <= d; at += step {
			out = append(out, l[i-1].lerp(l[i], at/d))
		}
		carry = d - (at - step)
	}
	if end := l[len(l)-1]; out[len(out)-1].to(end) > step/4 {
		out = append(out, end)
	}
	return out
}

func length(l []pt) float64 {
	var d float64
	for i := 1; i < len(l); i++ {
		d += l[i-1].to(l[i])
	}
	return d
}
