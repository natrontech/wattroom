package geo

import (
	"math"
	"slices"
	"sort"
)

// Cover is what lies on the ground, one byte a cell. The numbers are the
// client's too ($lib/world/real/data.ts LAID): add at the end.
type cover = uint8

const (
	coverNone cover = iota
	coverForest
	coverMeadow
	coverFields
	coverTown
	coverBog
	coverRock
	coverScree
	coverSand
	coverWater
	coverIce
	coverScrub
)

// coverOf is a landuse's cover; coverNone for what is not ground.
var coverOf = map[string]cover{
	"forest": coverForest, "wood": coverForest,
	"meadow": coverMeadow, "grassland": coverMeadow, "grass": coverMeadow, "pitch": coverMeadow,
	"aerodrome": coverMeadow, "airfield": coverMeadow,
	"playground": coverMeadow, "recreation_ground": coverMeadow, "village_green": coverMeadow,
	"farmland": coverFields, "orchard": coverFields, "vineyard": coverFields,
	"residential": coverTown, "commercial": coverTown, "retail": coverTown, "industrial": coverTown,
	"railway": coverTown, "school": coverTown, "kindergarten": coverTown, "university": coverTown,
	"college": coverTown, "hospital": coverTown, "military": coverTown, "park": coverTown,
	"garden": coverTown, "cemetery": coverTown, "allotments": coverTown, "golf_course": coverTown,
	"farmyard": coverTown, "zoo": coverTown, "attraction": coverTown,
	"wetland": coverBog, "bare_rock": coverRock, "scree": coverScree,
	"sand": coverSand, "beach": coverSand, "glacier": coverIce, "scrub": coverScrub, "heath": coverScrub,
}

// block is one square of a place's ground, by its index from the frame's origin.
type block = [2]int

// sheet is one resolution of the ground: blocks `side` metres across, held
// only where the rider may see them.
type sheet struct {
	side float64
	// heights and covers a block's edge.
	h, c int
	// blocks in the order they are sent.
	order  []block
	height map[block][]float64
	cover  map[block][]cover
}

func newSheet(side float64, h, c int) *sheet {
	return &sheet{side: side, h: h, c: c, height: map[block][]float64{}, cover: map[block][]cover{}}
}

func (s *sheet) blockOf(p pt) block {
	return block{int(math.Floor(p.x / s.side)), int(math.Floor(p.z / s.side))}
}

func (s *sheet) rect(b block) rect {
	lo := pt{float64(b[0]) * s.side, float64(b[1]) * s.side}
	return rect{lo, pt{lo.x + s.side, lo.z + s.side}}
}

// along lists the blocks within r of the line, and none within hidden of the
// square an end lies in. Measured from the end itself, the middle of what is
// missing would be somebody's door; from the map's own square, which is the
// same for every route out of that door, it is the square and no more
// (docs/spec/roads.md).
func (s *sheet) along(line []pt, r float64, ends []rect, hidden float64) {
	seen := map[block]bool{}
	for _, p := range line {
		lo, hi := s.blockOf(pt{p.x - r, p.z - r}), s.blockOf(pt{p.x + r, p.z + r})
		for j := lo[1]; j <= hi[1]; j++ {
			for i := lo[0]; i <= hi[0]; i++ {
				b := block{i, j}
				if seen[b] || s.rect(b).off(rect{p, p}) > r {
					continue
				}
				seen[b] = true
				if !slices.ContainsFunc(ends, func(e rect) bool { return s.rect(b).off(e) <= hidden }) {
					s.order = append(s.order, b)
				}
			}
		}
	}
	sort.Slice(s.order, func(a, b int) bool {
		p, q := s.order[a], s.order[b]
		return p[1] < q[1] || p[1] == q[1] && p[0] < q[0]
	})
	for _, b := range s.order {
		s.cover[b] = make([]cover, s.c*s.c)
	}
}

// shows is whether a point lies in ground the rider may see.
func (s *sheet) shows(p pt) bool {
	_, ok := s.cover[s.blockOf(p)]
	return ok
}

// coverAt is what lies at a point, coverNone outside the sheet.
func (s *sheet) coverAt(p pt) cover {
	b := s.blockOf(p)
	c := s.cover[b]
	if c == nil {
		return coverNone
	}
	cell := s.side / float64(s.c)
	i := min(int((p.x-float64(b[0])*s.side)/cell), s.c-1)
	j := min(int((p.z-float64(b[1])*s.side)/cell), s.c-1)
	return c[j*s.c+i]
}

// cellAt is the cell (i, j), counted from the frame's origin; nil outside the sheet.
func (s *sheet) cellAt(i, j int) *cover {
	b := block{floorDiv(i, s.c), floorDiv(j, s.c)}
	c := s.cover[b]
	if c == nil {
		return nil
	}
	return &c[(j-b[1]*s.c)*s.c+i-b[0]*s.c]
}

// set lays v over the cell a point lies in.
func (s *sheet) set(p pt, v cover) {
	cell := s.side / float64(s.c)
	if c := s.cellAt(int(math.Floor(p.x/cell)), int(math.Floor(p.z/cell))); c != nil {
		*c = v
	}
}

// mend gives a bare cell between others what most of them have: the strip a
// lane leaves between two fields is narrower than a cell of the far land, and
// would else be dots along it.
func (s *sheet) mend() {
	type patch struct {
		at *cover
		v  cover
	}
	var all []patch
	for _, b := range s.order {
		for k, c := range s.cover[b] {
			if c != coverNone {
				continue
			}
			var n [coverScrub + 1]int
			named := 0
			for d := range 9 {
				if o := s.cellAt(b[0]*s.c+k%s.c+d%3-1, b[1]*s.c+k/s.c+d/3-1); o != nil && *o != coverNone && *o != coverWater {
					n[*o]++
					named++
				}
			}
			if named < 5 {
				continue
			}
			best := coverNone
			for v := range n {
				if n[v] > n[best] {
					best = cover(v) //nolint:gosec // an index of a dozen
				}
			}
			all = append(all, patch{&s.cover[b][k], best})
		}
	}
	for _, p := range all {
		*p.at = p.v
	}
}

// paint lays v over every cell whose middle lies inside the rings.
func (s *sheet) paint(rings [][]pt, v cover) {
	cell := s.side / float64(s.c)
	scan(rings, cell, func(j, i0, i1 int) {
		bj := floorDiv(j, s.c)
		for i := i0; i < i1; {
			bi := floorDiv(i, s.c)
			end := min(i1, (bi+1)*s.c)
			if c := s.cover[block{bi, bj}]; c != nil {
				row := c[(j-bj*s.c)*s.c:]
				for k := i; k < end; k++ {
					row[k-bi*s.c] = v
				}
			}
			i = end
		}
	})
}

func floorDiv(a, b int) int {
	q := a / b
	if a%b != 0 && (a < 0) != (b < 0) {
		q--
	}
	return q
}

// scan calls run with every stretch of cells, i0 up to i1 of row j, whose
// middles lie inside the rings: in an odd number of them, so a hole is one.
func scan(rings [][]pt, cell float64, run func(j, i0, i1 int)) {
	lo, hi := math.Inf(1), math.Inf(-1)
	for _, r := range rings {
		for _, p := range r {
			lo, hi = min(lo, p.z), max(hi, p.z)
		}
	}
	if lo > hi {
		return
	}
	j0 := int(math.Ceil(lo/cell - 0.5))
	rows := make([][]float64, max(0, int(math.Floor(hi/cell-0.5))-j0+1))
	for _, r := range rings {
		for k := range r {
			a, b := r[k], r[(k+1)%len(r)]
			if a.z > b.z {
				a, b = b, a
			}
			for j := int(math.Ceil(a.z/cell - 0.5)); ; j++ {
				z := (float64(j) + 0.5) * cell
				if z >= b.z {
					break
				}
				if z >= a.z && j >= j0 && j-j0 < len(rows) {
					rows[j-j0] = append(rows[j-j0], a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z))
				}
			}
		}
	}
	for k, xs := range rows {
		sort.Float64s(xs)
		for i := 0; i+1 < len(xs); i += 2 {
			i0, i1 := int(math.Ceil(xs[i]/cell-0.5)), int(math.Ceil(xs[i+1]/cell-0.5))
			if i1 > i0 {
				run(j0+k, i0, i1)
			}
		}
	}
}

// ringArea is a ring's area in square metres, its sign the way it turns.
func ringArea(r []pt) float64 {
	var a float64
	for i, p := range r {
		q := r[(i+1)%len(r)]
		a += p.x*q.z - q.x*p.z
	}
	return a / 2
}

func middle(r []pt) pt {
	var m pt
	for _, p := range r {
		m.x += p.x / float64(len(r))
		m.z += p.z / float64(len(r))
	}
	return m
}
