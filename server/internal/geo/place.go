package geo

import (
	"context"
	"errors"
	"fmt"
	"math"
	"runtime"
	"slices"
	"sort"
	"sync"

	"github.com/natrontech/wattroom/server/internal/road"
)

// The reach of what is drawn beside a road, in metres from it
// (docs/spec/world.md "Real scenery").
const (
	// nearM is how far out the ground is fine and its cover the map's own.
	nearM = 1000.0
	// farM is how far the land is seen: $lib/world/terrain-mesh.ts REACH.far, and a little.
	farM = 10_500.0
	// houseM and shedM are how far off a building and a shed are still drawn.
	houseM = 600.0
	shedM  = 150.0
	// mainM, streetM and laneM are the same of the roads, by their size.
	mainM   = 1000.0
	streetM = 500.0
	laneM   = 250.0
	// riverM and streamM of running water.
	riverM  = 1000.0
	streamM = 300.0
	// villageM is how near a village's middle the road passes through it.
	villageM = 400.0

	// A block is kept back whole where an end lies near it, so the far ones are
	// no bigger than that asks for.
	nearSide, nearH, nearC = 640.0, 32, 64
	farSide, farH, farC    = 800.0, 8, 16

	nearZoom, farZoom = 15, 12
	// endZoom is the map square an end is hidden in: 600 to 1,200 m across.
	endZoom = 15

	// longest is how many times its road's length a shape may measure. They are
	// one line, and a shape that wanders would have the whole map read for it.
	longest = 1.2
)

// Route is a road and where it runs.
type Route struct {
	Shape   []road.LatLon
	LengthM float64
	// Heights are the ride's own, evenly along LengthM from end to end.
	Heights []float64
	// HiddenM is how much of either end is its owner's alone: that much of the
	// road, and the map that far round it.
	HiddenM float64
}

// Map is the operator's copy of the map: both files, open.
type Map struct{ tiles, ground *Archive }

// OpenMap opens the map's two files.
func OpenMap(tiles, ground string) (*Map, error) {
	t, err := Open(tiles)
	if err != nil {
		return nil, err
	}
	g, err := Open(ground)
	if err != nil {
		_ = t.Close()
		return nil, err
	}
	return &Map{tiles: t, ground: g}, nil
}

// Close lets go of both files.
func (m *Map) Close() error { return errors.Join(m.tiles.Close(), m.ground.Close()) }

var (
	// ErrOutside is a route that leaves the part of the world the map covers,
	// or whose shape is not its road's: one over the 180th meridian reads so too.
	ErrOutside = errors.New("geo: the route lies outside the map")
	// ErrHidden is a route that is all hidden ends.
	ErrHidden = errors.New("geo: no stretch of the route may be shown")
)

type street struct {
	class  class
	bridge bool
	line   []pt
}

type village struct {
	name string
	// m is the road's metre nearest its middle, and at that spot on the road.
	m  float64
	at pt
}

// Place is everything that stands along one route.
type Place struct {
	// ride is the road as it was recorded, and driftM how much higher a loop
	// came home than it left: 0 for a road with two ends.
	ride   Route
	driftM float64
	loop   bool
	road   matched
	// shown is the road between its hidden ends, as samples of the line. All
	// that is told of what stands along it is measured from these and no others.
	shown     [2]int
	near, far *sheet
	lakes     []lake
	runs      []run
	streets   []street
	// distant are the main roads farther off than streets reaches, distantRuns
	// and distantLakes the water past runs and lakes: the map's alone, the
	// world draws none of them.
	distant      []street
	distantRuns  []run
	distantLakes []lake
	strips       []strip
	airfields    []village
	houses       []house
	villages     []village
}

// Place builds what stands along a route, out of the two files and nothing
// else. What it leaves out round the route's ends it leaves out for
// everyone, its owner included: a ride's pictures are shown to others.
func (m *Map) Place(ctx context.Context, r Route) (*Place, error) {
	if len(r.Shape) < 2 || len(r.Heights) < 2 || r.LengthM <= 0 {
		return nil, errors.New("geo: a route with no road")
	}
	for _, p := range r.Shape {
		if !m.tiles.covers(p) || !m.ground.covers(p) {
			return nil, ErrOutside
		}
	}
	// Twice: where the frame's middle lies is told, so it is the middle of what may be.
	f := frameOf(r.Shape)
	long := 0.0
	for i := 1; i < len(r.Shape); i++ {
		long += f.local(r.Shape[i-1].Lat, r.Shape[i-1].Lon).to(f.local(r.Shape[i].Lat, r.Shape[i].Lon))
	}
	if long > r.LengthM*longest {
		return nil, ErrOutside
	}
	line := resample(f, r.Shape, r.LengthM)
	last := len(line) - 1
	shown := [2]int{int(math.Ceil(r.HiddenM / stepM)), last - int(math.Ceil(r.HiddenM/stepM))}
	if shown[1] <= shown[0] {
		return nil, ErrHidden
	}
	middle := make([]road.LatLon, 0, len(line))
	for _, p := range line[shown[0] : shown[1]+1] {
		lat, lon := f.global(p)
		middle = append(middle, road.LatLon{Lat: lat, Lon: lon})
	}
	f = frameOf(middle)
	line = resample(f, r.Shape, r.LengthM)
	b := builder{m: m, f: f, r: r, p: &Place{ride: r, shown: shown}, track: line}
	// The line's samples are a whole number of steps, and the road a few metres
	// more or less: inside, a metre is the samples' own, and Encode tells the road's.
	b.r.LengthM = float64(last) * stepM
	n := len(r.Heights) - 1
	if miss := r.Heights[n] - r.Heights[0]; math.Abs(miss) <= homeRiseM && line[0].to(line[last]) <= r.LengthM*closesWithin {
		b.p.loop, b.p.driftM = true, miss
		b.r.Heights = make([]float64, n+1)
		for i, h := range r.Heights {
			b.r.Heights[i] = h + miss*(0.5-float64(i)/float64(n))
		}
	}
	for _, p := range []pt{line[0], line[last]} {
		b.ends = append(b.ends, f.rect(f.tileOf(p, endZoom)))
	}
	steps := []func(context.Context) error{b.read, b.roads, b.distant, b.airfields, b.ground, b.covers, b.water, b.distantWater, b.buildings, b.names}
	for _, step := range steps {
		if err := step(ctx); err != nil {
			return nil, err
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
	}
	return b.p, nil
}

// A road whose ends lie this near each other, as a share of its length, and
// this near in height, is a loop: its barometer came home a little off where
// it left, and the miss is spread along it, as $lib/world/road-route.ts does
// with any loop (CLOSES_WITHIN, HOME_RISE_M). The ground is fitted to that.
const (
	closesWithin = 0.01
	homeRiseM    = 30.0
)

func (a *Archive) covers(p road.LatLon) bool {
	return p.Lat >= a.South && p.Lat <= a.North && p.Lon >= a.West && p.Lon <= a.East
}

// resample walks a shape in steps of the road's own metres: the shape is as
// long as it is, the road as long as it was ridden, and a metre of one is the
// same share of the other.
func resample(f frame, shape []road.LatLon, lengthM float64) []pt {
	pts := make([]pt, len(shape))
	along := make([]float64, len(shape))
	for i, p := range shape {
		pts[i] = f.local(p.Lat, p.Lon)
		if i > 0 {
			along[i] = along[i-1] + pts[i-1].to(pts[i])
		}
	}
	n := max(2, int(math.Round(lengthM/stepM))+1)
	out := make([]pt, n)
	k := 1
	for i := range out {
		m := along[len(along)-1] * float64(i) / float64(n-1)
		for k < len(pts)-1 && along[k] < m {
			k++
		}
		t := 0.0
		if d := along[k] - along[k-1]; d > 0 {
			t = min(1, max(0, (m-along[k-1])/d))
		}
		out[i] = pts[k-1].lerp(pts[k], t)
	}
	return out
}

// builder holds what one place is built from, step by step.
type builder struct {
	m     *Map
	f     frame
	r     Route
	p     *Place
	track []pt
	ends  []rect

	nearTiles, farTiles []placed
	ways                []way
	// road is the line the ride is drawn on, by its cells.
	road segments
}

// placed is one tile read, its features in the place's own frame.
type placed struct {
	at     tileAt
	layers map[string][]thing
}

type thing struct {
	feature
	// lines are parts in the frame.
	lines [][]pt
}

// each runs fn over n jobs on half the cores the server may use, the sessions
// being ridden have the rest, and stops at the first error.
func each(ctx context.Context, n int, fn func(int) error) error {
	var (
		wg    sync.WaitGroup
		mu    sync.Mutex
		first error
		next  int
	)
	take := func() (int, bool) {
		mu.Lock()
		defer mu.Unlock()
		if first == nil {
			first = ctx.Err()
		}
		if first != nil || next >= n {
			return 0, false
		}
		next++
		return next - 1, true
	}
	for range min(n, max(1, runtime.GOMAXPROCS(0)/2)) {
		wg.Go(func() {
			for i, ok := take(); ok; i, ok = take() {
				if err := caught(fn, i); err != nil {
					mu.Lock()
					if first == nil {
						first = err
					}
					mu.Unlock()
				}
			}
		})
	}
	wg.Wait()
	return first
}

// caught is fn(i), a panic in it its error: on a goroutine of our own it would
// take every ride on the server with it (safego). Without the stack, whose
// arguments say which tiles were read.
func caught(fn func(int) error, i int) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("geo: panic: %v", r)
		}
	}()
	return fn(i)
}

// load reads the tiles within r of the track, and every other one a block of
// the sheet reaches into: ground with no tile under it would be told as bare.
func (b *builder) load(ctx context.Context, s *sheet, r float64, zoom int, layers ...string) ([]placed, error) {
	zoom = min(zoom, b.m.tiles.MaxZoom)
	list := b.f.tilesWithin(b.track, r, zoom)
	seen := map[tileAt]bool{}
	for _, t := range list {
		seen[t] = true
	}
	for _, k := range s.order {
		lo, hi := b.f.tileOf(s.rect(k).lo, zoom), b.f.tileOf(s.rect(k).hi, zoom)
		for y := lo.y; y <= hi.y; y++ {
			for x := lo.x; x <= hi.x; x++ {
				if t := (tileAt{zoom, x, y}); !seen[t] {
					seen[t] = true
					list = append(list, t)
				}
			}
		}
	}
	out := make([]placed, len(list))
	err := each(ctx, len(list), func(i int) error {
		raw, err := b.m.tiles.Tile(list[i].z, list[i].x, list[i].y)
		if errors.Is(err, errNoTile) {
			return nil
		}
		if err != nil {
			return err
		}
		read, err := decode(raw, layers...)
		if err != nil {
			return err
		}
		t := placed{at: list[i], layers: map[string][]thing{}}
		for name, l := range read {
			in := list[i].placeIn(b.f, l.extent)
			things := make([]thing, 0, len(l.features))
			for _, ft := range l.features {
				parts := ft.parts
				if ft.kind == geomLine {
					// To the tile's own edge, so the next tile's piece starts where this one ends.
					parts = clipLines(parts, int32(l.extent))
				}
				th := thing{feature: ft, lines: make([][]pt, len(parts))}
				for k, part := range parts {
					th.lines[k] = make([]pt, len(part))
					for n, v := range part {
						th.lines[k][n] = in(v)
					}
				}
				things = append(things, th)
			}
			t.layers[name] = things
		}
		out[i] = t
		return nil
	})
	return out, err
}

// clipLines cuts lines at a tile's edges, 0 and extent.
func clipLines(parts [][][2]int32, extent int32) [][][2]int32 {
	in := func(p [2]int32) bool { return p[0] >= 0 && p[1] >= 0 && p[0] <= extent && p[1] <= extent }
	var out [][][2]int32
	for _, l := range parts {
		var run [][2]int32
		for i, p := range l {
			if i > 0 && (!in(l[i-1]) || !in(p)) {
				a, b, ok := clipSegment(l[i-1], p, extent)
				if !ok {
					// It leaves from a point on the edge itself, what it has is whole; or comes in at one.
					if len(run) > 1 {
						out = append(out, run)
					}
					run = nil
					if in(p) {
						run = append(run, p)
					}
					continue
				}
				if len(run) == 0 {
					run = append(run, a)
				}
				run = append(run, b)
				if !in(p) {
					out = append(out, run)
					run = nil
				}
				continue
			}
			if in(p) {
				run = append(run, p)
			}
		}
		if len(run) > 1 {
			out = append(out, run)
		}
	}
	return out
}

// clipSegment is the part of a straight inside 0 to e both ways (Liang–Barsky).
func clipSegment(a, b [2]int32, e int32) (p, q [2]int32, ok bool) {
	t0, t1 := 0.0, 1.0
	dx, dy := float64(b[0]-a[0]), float64(b[1]-a[1])
	for _, c := range [4][2]float64{
		{-dx, float64(a[0])}, {dx, float64(e - a[0])}, {-dy, float64(a[1])}, {dy, float64(e - a[1])},
	} {
		if c[0] == 0 {
			if c[1] < 0 {
				return p, q, false
			}
			continue
		}
		t := c[1] / c[0]
		if c[0] < 0 {
			t0 = max(t0, t)
		} else {
			t1 = min(t1, t)
		}
	}
	if t0 >= t1 {
		return p, q, false
	}
	at := func(t float64) [2]int32 {
		return [2]int32{a[0] + int32(math.Round(dx*t)), a[1] + int32(math.Round(dy*t))}
	}
	return at(t0), at(t1), true
}

func (b *builder) read(ctx context.Context) (err error) {
	b.p.near, b.p.far = newSheet(nearSide, nearH, nearC), newSheet(farSide, farH, farC)
	open := b.track[b.p.shown[0] : b.p.shown[1]+1]
	b.p.near.along(open, nearM, b.ends, b.r.HiddenM)
	b.p.far.along(open, farM, b.ends, b.r.HiddenM)
	if b.nearTiles, err = b.load(ctx, b.p.near, nearM, nearZoom, "roads", "buildings", "landuse", "water", "places", "pois"); err != nil {
		return err
	}
	b.farTiles, err = b.load(ctx, b.p.far, farM, farZoom, "roads", "landuse", "water", "pois")
	return err
}

var classOf = map[string]class{
	"motorway": classMotorway, "motorway_link": classMotorway,
	"trunk": classMain, "trunk_link": classMain, "primary": classMain, "primary_link": classMain,
	"secondary": classMain, "secondary_link": classMain,
	"tertiary": classStreet, "tertiary_link": classStreet, "unclassified": classStreet,
	"residential": classStreet, "living_street": classLane, "service": classLane, "pedestrian": classLane,
	"alley": classLane, "driveway": classLane, "parking_aisle": classLane, "raceway": classLane,
	"track": classTrack, "cycleway": classPath, "path": classPath, "bridleway": classPath, "footway": classPath,
}

// roads reads the roads, lays the ride's own on them, and keeps the others
// that run near it.
func (b *builder) roads(ctx context.Context) error {
	for _, t := range b.nearTiles {
		for _, r := range t.layers["roads"] {
			c := classOf[r.str("kind_detail")]
			if r.kind != geomLine || c == classNone {
				continue
			}
			for _, l := range r.lines {
				b.ways = append(b.ways, way{line: l, class: c, bridge: r.is("is_bridge"), tunnel: r.is("is_tunnel")})
			}
		}
	}
	b.p.road = match(b.track, b.ways)
	b.road = newSegments(200)
	line := b.p.road.line
	for i := b.p.shown[0] + 1; i <= b.p.shown[1]; i++ {
		b.road.add(segment{line[i-1], line[i], i - 1})
	}
	// Nothing is told of what carries the road where its surroundings are not.
	shown := func(s [2]float64) bool {
		for m := s[0]; m <= s[1]; m += stepM {
			if !b.p.near.shows(line[min(len(line)-1, int(m/stepM))]) {
				return false
			}
		}
		return true
	}
	b.p.road.bridges = filter(b.p.road.bridges, shown)
	b.p.road.tunnels = filter(b.p.road.tunnels, shown)
	reach := map[class]float64{
		classMotorway: mainM, classMain: mainM, classStreet: streetM, classLane: laneM, classTrack: laneM,
	}
	// One street is many ways of the map, and cut again at every tile's edge: strung together it has no seam where it goes on.
	var ways []way
	for _, c := range []class{classMotorway, classMain, classStreet, classLane, classTrack} {
		for _, bridge := range []bool{false, true} {
			var lines [][]pt
			for _, w := range b.ways {
				if w.class == c && w.bridge == bridge && !w.tunnel {
					lines = append(lines, w.line)
				}
			}
			for _, l := range strung(lines) {
				ways = append(ways, way{line: l, class: c, bridge: bridge})
			}
		}
	}
	seen := make([][][]pt, len(ways))
	err := each(ctx, len(ways), func(i int) error {
		seen[i] = b.visible(ways[i].line, reach[ways[i].class], true)
		return nil
	})
	for i, w := range ways {
		for _, l := range seen[i] {
			b.p.streets = append(b.p.streets, street{class: w.class, bridge: w.bridge, line: thin(l, 0.4)})
		}
	}
	return err
}

// distant keeps the motorways and main roads of the far land, from where the
// near land's own leave off.
func (b *builder) distant(context.Context) error {
	for _, c := range []class{classMotorway, classMain} {
		var lines [][]pt
		for _, t := range b.farTiles {
			for _, r := range t.layers["roads"] {
				if r.kind == geomLine && classOf[r.str("kind_detail")] == c && !r.is("is_tunnel") {
					lines = append(lines, r.lines...)
				}
			}
		}
		for _, l := range strung(lines) {
			for _, run := range b.beyond(l, mainM) {
				b.p.distant = append(b.p.distant, street{class: c, line: thin(run, 10)})
			}
		}
	}
	return nil
}

// beyond is the parts of a line on the far land the rider may see, from where
// what is drawn of it within r of the road leaves off.
func (b *builder) beyond(l []pt, r float64) [][]pt {
	return pieces(walk(l, 10), func(p pt) bool {
		if !b.p.far.shows(p) {
			return false
		}
		if !b.p.near.shows(p) {
			return true
		}
		d, _ := b.toRoad(p, r)
		return d >= r
	})
}

// pieces are the stretches of a line whose points are all ok.
func pieces(l []pt, ok func(pt) bool) [][]pt {
	var out [][]pt
	from := 0
	for i := 0; i <= len(l); i++ {
		if i < len(l) && ok(l[i]) {
			continue
		}
		if i-from > 1 {
			out = append(out, l[from:i:i])
		}
		from = i + 1
	}
	return out
}

// strip is a runway or a taxiway.
type strip struct {
	wide float64
	line []pt
}

const (
	taxiwayM = 12.0
	// fieldM is how near one of its runways an airfield's name stands.
	fieldM = 2000.0
)

// airfields reads the runways of the land in sight, and the names of their fields.
func (b *builder) airfields(context.Context) error {
	lines := map[string][][]pt{}
	for _, t := range b.farTiles {
		for _, r := range t.layers["roads"] {
			if r.kind == geomLine && r.str("kind") == "aeroway" {
				lines[r.str("kind_detail")] = append(lines[r.str("kind_detail")], r.lines...)
			}
		}
	}
	for _, kind := range []string{"runway", "taxiway"} {
		for _, l := range strung(lines[kind]) {
			wide := taxiwayM
			if kind == "runway" {
				// The map has no width here: a long one is a wide one.
				wide = min(max(length(l)/60, 18), 45)
			}
			for _, run := range pieces(walk(l, 20), b.p.far.shows) {
				b.p.strips = append(b.p.strips, strip{wide, thin(run, 1)})
			}
		}
	}
	// An airfield mapped as a point alone is not on the far tiles.
	for _, t := range slices.Concat(b.farTiles, b.nearTiles) {
		for _, p := range t.layers["pois"] {
			name := p.str("name")
			if p.kind != geomPoint || p.str("kind") != "aerodrome" || name == "" || len(p.lines) == 0 {
				continue
			}
			at := p.lines[0][0]
			beside := slices.ContainsFunc(b.p.strips, func(s strip) bool {
				for k := 1; k < len(s.line); k++ {
					if at.to(segment{a: s.line[k-1], b: s.line[k]}.nearest(at)) < fieldM {
						return true
					}
				}
				return false
			})
			told := slices.ContainsFunc(b.p.airfields, func(v village) bool { return v.name == name })
			if beside && !told && b.p.far.shows(at) {
				b.p.airfields = append(b.p.airfields, village{name: name, at: at})
			}
		}
	}
	return nil
}

func filter[T any](list []T, keep func(T) bool) []T {
	out := list[:0]
	for _, v := range list {
		if keep(v) {
			out = append(out, v)
		}
	}
	return out
}

// toRoad is a point's distance to the ride's own road, r where it is farther,
// and the way the road runs there.
func (b *builder) toRoad(p pt, r float64) (float64, pt) {
	best, way := r, pt{}
	// Most of what is asked about stands close by: near first, and only then the rest.
	for _, q := range [2]float64{min(r, 100), r} {
		b.road.near(p, q, func(g segment) {
			if d := p.to(g.nearest(p)); d < best {
				best, way = d, pt{g.b.x - g.a.x, g.b.z - g.a.z}
			}
		})
		if best <= q {
			break
		}
	}
	return best, way
}

// visible is the parts of a line within r of the road, on ground the rider
// may see. A road's own line is left out where it is the one ridden: the map
// and the ride would draw it twice.
func (b *builder) visible(l []pt, r float64, notRidden bool) [][]pt {
	var out [][]pt
	var run []pt
	done := func() {
		if len(run) > 1 {
			out = append(out, run)
		}
		run = nil
	}
	pts := walk(l, 8)
	for i, p := range pts {
		d, way := b.toRoad(p, r)
		ok := d < r && b.p.near.shows(p)
		if ok && notRidden && d < 9 {
			q := pts[min(i+1, len(pts)-1)]
			if i == len(pts)-1 {
				q = pts[max(0, i-1)]
			}
			u := pt{q.x - p.x, q.z - p.z}
			along := math.Abs(u.x*way.x+u.z*way.z) / max(1e-9, math.Hypot(u.x, u.z)*math.Hypot(way.x, way.z))
			ok = along < 0.9 && !(d < 1.5 && along > 0.8)
		}
		if !ok {
			done()
			continue
		}
		run = append(run, p)
	}
	done()
	return out
}

// ground reads the survey's heights and brings them to the road's own.
func (b *builder) ground(ctx context.Context) error {
	line := b.p.road.line[:b.p.shown[1]+1]
	fine, wide := newHeights(b.m.ground, b.f, 14), newHeights(b.m.ground, b.f, 60)
	carried := func(m float64) bool {
		for _, list := range [][][2]float64{b.p.road.bridges, b.p.road.tunnels} {
			for _, s := range list {
				if m >= s[0]-20 && m <= s[1]+20 {
					return true
				}
			}
		}
		return false
	}
	var at []pt
	var diff []float64
	for i := b.p.shown[0]; i < len(line); i++ {
		p, m := line[i], float64(i)*stepM
		if carried(m) {
			continue
		}
		h, ok, err := fine.at(p)
		if err != nil {
			return err
		}
		if ok {
			at = append(at, p)
			diff = append(diff, b.ride(m)-h)
		}
	}
	if len(at) == 0 {
		return ErrOutside
	}
	diff = calm(diff, 8)
	lo, hi := bounds(line)
	off := fitTo(pt{lo.x - farM - farSide, lo.z - farM - farSide}, pt{hi.x + farM + farSide, hi.z + farM + farSide}, at, diff)
	for _, s := range []struct {
		*sheet
		from *heights
	}{{b.p.near, fine}, {b.p.far, wide}} {
		got := make([][]float64, len(s.order))
		err := each(ctx, len(s.order), func(k int) error {
			g := make([]float64, s.h*s.h)
			step := s.side / float64(s.h)
			for j := range s.h {
				for i := range s.h {
					p := pt{float64(s.order[k][0])*s.side + float64(i)*step, float64(s.order[k][1])*s.side + float64(j)*step}
					h, ok, err := s.from.at(p)
					if err != nil || !ok {
						return err
					}
					g[j*s.h+i] = h + off.at(p)
				}
			}
			got[k] = g
			return nil
		})
		if err != nil {
			return err
		}
		order := s.order[:0]
		for k, block := range s.order {
			if got[k] == nil {
				delete(s.cover, block)
				continue
			}
			s.height[block] = got[k]
			order = append(order, block)
		}
		s.order = order
	}
	// A survey that read a bridge's deck for the ground would stand it through the road: under a bridge the ground lies clear of it.
	near := b.p.near
	step := near.side / float64(near.h)
	for _, s := range b.p.road.bridges {
		for m := s[0] + stepM; m < s[1]; m += stepM {
			p, deck := line[min(len(line)-1, int(m/stepM))], b.ride(m)
			for j := math.Floor((p.z - deckReachM) / step); j*step <= p.z+deckReachM; j++ {
				for i := math.Floor((p.x - deckReachM) / step); i*step <= p.x+deckReachM; i++ {
					if q := (pt{i * step, j * step}); p.to(q) <= deckReachM {
						near.lower(int(i), int(j), deck-deckClearM)
					}
				}
			}
		}
	}
	return nil
}

// Under a bridge the ground lies at least deckClearM below its deck, out to
// deckReachM from its line: a cell and a little of the near sheet.
const deckReachM, deckClearM = 24.0, 2.6

// lower brings the sheet's height at lattice point (i, j) down to most.
func (s *sheet) lower(i, j int, most float64) {
	b := block{floorDiv(i, s.h), floorDiv(j, s.h)}
	if h := s.height[b]; h != nil {
		k := (j-b[1]*s.h)*s.h + i - b[0]*s.h
		h[k] = min(h[k], most)
	}
}

// ride is the road's own height at a metre.
func (b *builder) ride(m float64) float64 { return b.r.heightAt(m) }

func (r Route) heightAt(m float64) float64 {
	h := r.Heights
	at := min(max(m/r.LengthM, 0), 1) * float64(len(h)-1)
	i := min(int(at), len(h)-2)
	return h[i] + (h[i+1]-h[i])*(at-float64(i))
}

// calm is a running mean, n samples either way.
func calm(v []float64, n int) []float64 {
	sum := make([]float64, len(v)+1)
	for i, x := range v {
		sum[i+1] = sum[i] + x
	}
	out := make([]float64, len(v))
	for i := range v {
		a, b := max(0, i-n), min(len(v), i+n+1)
		out[i] = (sum[b] - sum[a]) / float64(b-a)
	}
	return out
}

// covers paints the ground: towns first, then the land by its size, the small
// field over the wide wood it was cleared from, then the water.
func (b *builder) covers(context.Context) error {
	paint := func(s *sheet, tiles []placed) {
		type area struct {
			v     cover
			size  float64
			rings [][]pt
		}
		var all []area
		for _, t := range tiles {
			for _, l := range t.layers["landuse"] {
				if v := coverOf[l.str("kind")]; l.kind == geomArea && v != coverNone {
					size := 0.0
					for _, r := range l.lines {
						size += math.Abs(ringArea(r))
					}
					if v == coverTown {
						size += 1e12
					}
					all = append(all, area{v, size, l.lines})
				}
			}
			for _, w := range t.layers["water"] {
				if w.kind == geomArea && !small[w.str("kind")] {
					all = append(all, area{coverWater, -1, w.lines})
				}
			}
		}
		sort.SliceStable(all, func(i, j int) bool { return all[i].size > all[j].size })
		for _, a := range all {
			s.paint(a.rings, a.v)
		}
	}
	paint(b.p.near, b.nearTiles)
	paint(b.p.far, b.farTiles)
	b.p.far.mend()
	return nil
}

// small is water nobody rides past a shore of.
var small = map[string]bool{"fountain": true, "swimming_pool": true, "dock": true}

// running is water that flows: a strip down its course, not a sheet.
var running = map[string]bool{"river": true, "canal": true, "stream": true, "ditch": true, "drain": true}

// culvertM is the longest pipe a stream is still drawn through: one under a
// road or a yard. Into a longer one it goes, and comes out of.
const culvertM = 60.0

// waters are what the tiles have of it: standing water by its own number, the
// banks of running water and its lines, by their kind.
type waters struct {
	ids   []uint64
	still map[uint64][][][]pt
	banks map[string][][][]pt
	lines map[string][][]pt
}

// banksOf are those a course of this kind runs between. A river and a canal
// share theirs, the map calls one stretch of water either; a stream keeps to
// its own, or it would be as wide as the river it runs into.
func (w waters) banksOf(kind string) [][][]pt {
	if kind == "stream" {
		return w.banks[kind]
	}
	return slices.Concat(w.banks["river"], w.banks["canal"])
}

func watersOf(tiles []placed) waters {
	out := waters{still: map[uint64][][][]pt{}, banks: map[string][][][]pt{}, lines: map[string][][]pt{}}
	for _, t := range tiles {
		for _, w := range t.layers["water"] {
			kind, detail := w.str("kind"), w.str("kind_detail")
			if running[detail] {
				kind = detail
			}
			switch {
			case small[kind] || small[detail] || len(w.lines) == 0:
			case w.kind == geomArea && running[kind]:
				out.banks[kind] = append(out.banks[kind], w.lines)
			case w.kind == geomArea:
				if out.still[w.id] == nil {
					out.ids = append(out.ids, w.id)
				}
				out.still[w.id] = append(out.still[w.id], w.lines)
			case w.kind == geomLine && running[kind]:
				for _, l := range w.lines {
					if !w.is("is_tunnel") || length(l) <= culvertM {
						out.lines[kind] = append(out.lines[kind], l)
					}
				}
			}
		}
	}
	return out
}

func (b *builder) water(context.Context) error {
	w := watersOf(b.nearTiles)
	for _, id := range w.ids {
		b.lake(w.still[id])
	}
	for _, kind := range []string{"river", "canal", "stream"} {
		banks := w.banksOf(kind)
		for _, c := range join(w.lines[kind]) {
			b.run(c, kind, banks)
			if kind == "stream" {
				for _, l := range b.beyond(c, streamM) {
					b.distantRun(walk(l, 25), kind, banks)
				}
			}
		}
	}
	return nil
}

// distantWater is the far land's: its lakes' shores and its rivers, for the
// map, and the rivers on its cover, which a river narrower than a cell would
// else leave as a row of dots.
func (b *builder) distantWater(context.Context) error {
	w := watersOf(b.farTiles)
	// This far out a lake has another number in every tile it lies in: what touches is one.
	var still [][][]pt
	for _, id := range w.ids {
		still = append(still, w.still[id]...)
	}
	for _, l := range touching(still) {
		if areaOf(l) >= leastFarM2 {
			b.p.distantLakes = append(b.p.distantLakes, outlines(wetness(l, farCellM, b.p.far.shows).shores(), 5)...)
		}
	}
	for _, kind := range []string{"river", "canal"} {
		banks := w.banksOf(kind)
		for _, c := range join(w.lines[kind]) {
			course, wide := flowing(walk(c, 20), kind, banks, b.p.far.shows)
			for i, p := range course {
				if wide[i] >= leastFarWideM {
					b.p.far.set(p, coverWater)
				}
			}
			for _, l := range b.beyond(c, riverM) {
				b.distantRun(walk(l, 50), kind, banks)
			}
		}
	}
	return nil
}

func (b *builder) distantRun(l []pt, kind string, banks [][][]pt) {
	course, wide := flowing(l, kind, banks, b.p.far.shows)
	b.p.distantRuns = append(b.p.distantRuns, run{course: course, wide: wide})
}

// touching sorts areas into groups whose boxes touch, one with the next.
func touching(pieces [][][]pt) [][][][]pt {
	boxes := make([]rect, len(pieces))
	for i, p := range pieces {
		boxes[i].lo, boxes[i].hi = bounds(p[0])
	}
	used := make([]bool, len(pieces))
	var out [][][][]pt
	for i := range pieces {
		if used[i] {
			continue
		}
		used[i] = true
		group := []int{i}
		for k := 0; k < len(group); k++ {
			for j := i + 1; j < len(pieces); j++ {
				if !used[j] && boxes[group[k]].off(boxes[j]) < 1 {
					used[j] = true
					group = append(group, j)
				}
			}
		}
		all := make([][][]pt, len(group))
		for k, j := range group {
			all[k] = pieces[j]
		}
		out = append(out, all)
	}
	return out
}

// areaOf is the ground rings cover, less the islands in them.
func areaOf(pieces [][][]pt) float64 {
	area := 0.0
	for _, rings := range pieces {
		for k, r := range rings {
			if a := math.Abs(ringArea(r)); k == 0 {
				area += a
			} else {
				area -= a
			}
		}
	}
	return area
}

func (b *builder) lake(pieces [][][]pt) {
	if areaOf(pieces) < leastLakeM2 {
		return
	}
	l := wetness(pieces, lakeCellM, b.p.near.shows)
	// The survey measures a lake's face: the middle of what it says of it, and under the road beside it.
	var faces []float64
	for j := range l.nz {
		for i := range l.nx {
			if l.v[j*l.nx+i] > 0.9 {
				if h, ok := b.p.near.heightAt(l.node(i, j)); ok {
					faces = append(faces, h)
				}
			}
		}
	}
	if len(faces) == 0 {
		return
	}
	sort.Float64s(faces)
	level := faces[len(faces)/2]
	for i := b.p.shown[0]; i <= b.p.shown[1]; i++ {
		p := b.p.road.line[i]
		u, v := int((p.x-l.x0)/l.cell), int((p.z-l.z0)/l.cell)
		if r := int(math.Ceil(30 / l.cell)); u >= -r && v >= -r && u < l.nx+r && v < l.nz+r && l.any(u, v, r) {
			level = min(level, b.ride(float64(i)*stepM)-1)
		}
	}
	outs := outlines(l.shores(), 1.2)
	if len(outs) == 0 {
		return
	}
	l.lay(b.p.near, level)
	for _, o := range outs {
		o.level = level
		b.p.lakes = append(b.p.lakes, o)
	}
}

func (l *lattice) any(u, v, r int) bool {
	for j := max(0, v-r); j <= min(l.nz-1, v+r); j++ {
		for i := max(0, u-r); i <= min(l.nx-1, u+r); i++ {
			if l.v[j*l.nx+i] > 0.5 {
				return true
			}
		}
	}
	return false
}

// heightAt is the sheet's ground at a point, where it and its neighbours are held.
func (s *sheet) heightAt(p pt) (float64, bool) {
	step := s.side / float64(s.h)
	x, z := p.x/step, p.z/step
	i, j := int(math.Floor(x)), int(math.Floor(z))
	u, v := x-float64(i), z-float64(j)
	g := func(i, j int) (float64, bool) {
		b := block{floorDiv(i, s.h), floorDiv(j, s.h)}
		h := s.height[b]
		if h == nil {
			return 0, false
		}
		return h[(j-b[1]*s.h)*s.h+i-b[0]*s.h], true
	}
	a, ok1 := g(i, j)
	c, ok2 := g(i+1, j)
	d, ok3 := g(i, j+1)
	e, ok4 := g(i+1, j+1)
	return (a*(1-u)+c*u)*(1-v) + (d*(1-u)+e*u)*v, ok1 && ok2 && ok3 && ok4
}

// halves are how wide running water is from its middle where no bank is mapped.
var halves = map[string]float64{"river": 3.5, "canal": 3, "stream": 1.3}

func (b *builder) run(course []pt, kind string, banks [][][]pt) {
	r := riverM
	if kind == "stream" {
		r = streamM
	}
	for _, l := range b.visible(course, r, false) {
		if length(l) < 80 {
			continue
		}
		var out run
		out.course, out.wide = flowing(walk(l, 20), kind, banks, b.p.near.shows)
		if kind != "stream" {
			out.levels = b.levels(out.course)
			if out.levels == nil {
				continue
			}
		}
		b.p.runs = append(b.p.runs, out)
	}
}

// flowing is a course moved to the middle of its banks, where that is ground
// the rider may see, and how wide the water is at each of its points.
func flowing(pts []pt, kind string, banks [][][]pt, shows func(pt) bool) (course []pt, wide []float64) {
	course, wide = slices.Clone(pts), make([]float64, len(pts))
	lo, hi := bounds(pts)
	var beside [][][]pt
	for _, k := range banks {
		if l, h := bounds(k[0]); l.x < hi.x+10 && h.x > lo.x-10 && l.z < hi.z+10 && h.z > lo.z-10 {
			beside = append(beside, k)
		}
	}
	for i, p := range pts {
		p0, p1 := pts[max(0, i-1)], pts[min(len(pts)-1, i+1)]
		d := max(1e-9, p0.to(p1))
		n := pt{-(p1.z - p0.z) / d, (p1.x - p0.x) / d}
		left, right := reachOf(beside, p, n), reachOf(beside, p, pt{-n.x, -n.z})
		half := (left + right) / 2
		if mid := (pt{p.x + n.x*(left-right)/2, p.z + n.z*(left-right)/2}); half >= halves[kind] && shows(mid) {
			course[i] = mid
		}
		wide[i] = 2 * max(half, halves[kind])
	}
	return course, calm(wide, 2)
}

// reachOf is how far the water goes from p along n before its bank.
func reachOf(banks [][][]pt, p, n pt) float64 {
	const most, step = 90.0, 2.0
	wet := func(q pt) bool {
		for _, rings := range banks {
			in := false
			for _, r := range rings {
				in = in != inRing(r, q)
			}
			if in {
				return true
			}
		}
		return false
	}
	d := 0.0
	for ; d < most && wet(pt{p.x + n.x*d, p.z + n.z*d}); d += step {
	}
	return d
}

// levels are a river's own down its course: the survey's, never rising; nil
// where it has none. A course the map drew uphill is turned round.
func (b *builder) levels(course []pt) []float64 {
	raw := make([]float64, len(course))
	for i, p := range course {
		h, ok := b.p.near.heightAt(p)
		if !ok {
			return nil
		}
		raw[i] = h
	}
	raw = calm(raw, 2)
	if raw[len(raw)-1] > raw[0]+3 {
		for i, j := 0, len(raw)-1; i < j; i, j = i+1, j-1 {
			raw[i], raw[j] = raw[j], raw[i]
			course[i], course[j] = course[j], course[i]
		}
	}
	// Halfway between the lowest it has been and the highest it will be: a bridge deck in the survey lifts nothing, and a pool digs nothing.
	n := len(raw)
	down, up := make([]float64, n), make([]float64, n)
	for i := range raw {
		down[i] = raw[i]
		if i > 0 {
			down[i] = min(down[i], down[i-1])
		}
		k := n - 1 - i
		up[k] = raw[k]
		if i > 0 {
			up[k] = max(up[k], up[k+1])
		}
	}
	for i := range raw {
		raw[i] = down[i]*0.8 + up[i]*0.2 - 0.3
	}
	return raw
}

func (b *builder) buildings(context.Context) error {
	type whole struct {
		pieces [][]pt
		height float64
	}
	all := map[uint64]*whole{}
	var ids []uint64
	var churches []pt
	var fields [][]pt
	for _, t := range b.nearTiles {
		for _, l := range t.layers["landuse"] {
			if k := l.str("kind"); l.kind == geomArea && len(l.lines) > 0 && (k == "aerodrome" || k == "airfield") {
				fields = append(fields, l.lines[0])
			}
		}
		for _, h := range t.layers["buildings"] {
			if h.kind != geomArea || h.str("kind") != "building" || len(h.lines) == 0 {
				continue
			}
			w := all[h.id]
			if w == nil {
				w = &whole{}
				all[h.id] = w
				ids = append(ids, h.id)
			}
			w.pieces = append(w.pieces, h.lines[0])
			w.height = max(w.height, h.num("height"))
		}
		for _, p := range t.layers["pois"] {
			if p.kind == geomPoint && p.str("kind") == "place_of_worship" && p.str("kind_detail") == "christian" && len(p.lines) > 0 {
				churches = append(churches, p.lines[0][0])
			}
		}
	}
	for _, id := range ids {
		w := all[id]
		ring := w.pieces[0]
		if len(w.pieces) > 1 {
			// Cut by a tile's edge: the outline round its pieces.
			var pts []pt
			for _, p := range w.pieces {
				pts = append(pts, p...)
			}
			ring = hull(pts)
		}
		area := math.Abs(ringArea(ring))
		at := middle(ring)
		r := houseM
		if area < 45 {
			r = shedM
		}
		if d, _ := b.toRoad(at, r); d >= r || !b.p.near.shows(at) {
			continue
		}
		church := false
		if area > 70 {
			for _, c := range churches {
				church = church || c.to(at) < 60 && (inRing(ring, c) || c.to(at) < 12)
			}
		}
		flown := slices.ContainsFunc(fields, func(f []pt) bool { return inRing(f, at) })
		for _, h := range boxes(ring) {
			h.id = id
			h.finish(w.height, b.p.near.coverAt(at), area, church && h.footprintArea > 60)
			if h.kind == kindBarn && flown {
				h.kind = kindHall // a hangar stands in grass as a barn does
			}
			b.p.houses = append(b.p.houses, h)
		}
	}
	b.p.houses = apart(b.p.houses)
	return nil
}

func (b *builder) names(context.Context) error {
	rank := map[string]int{"city": 4, "town": 3, "village": 2, "hamlet": 1}
	type named struct {
		village
		rank int
	}
	var all []named
	for _, t := range b.nearTiles {
		for _, p := range t.layers["places"] {
			k := rank[p.str("kind_detail")]
			name := p.str("name")
			if p.kind != geomPoint || k == 0 || name == "" || len(p.lines) == 0 {
				continue
			}
			c := p.lines[0][0]
			best, at := villageM, -1
			for i := b.p.shown[0]; i <= b.p.shown[1]; i++ {
				if q := b.p.road.line[i]; c.to(q) < best && b.p.near.shows(q) {
					best, at = c.to(q), i
				}
			}
			if at >= 0 && b.p.near.shows(c) {
				all = append(all, named{village{name: name, m: float64(at) * stepM, at: b.p.road.line[at]}, k})
			}
		}
	}
	// Two names within a street's length of each other: the bigger place's.
	sort.SliceStable(all, func(i, j int) bool { return all[i].rank > all[j].rank })
	for _, v := range all {
		clash := false
		for _, w := range b.p.villages {
			clash = clash || math.Abs(w.m-v.m) < 500 || w.name == v.name
		}
		if !clash {
			b.p.villages = append(b.p.villages, v.village)
		}
	}
	sort.Slice(b.p.villages, func(i, j int) bool { return b.p.villages[i].m < b.p.villages[j].m })
	return nil
}
