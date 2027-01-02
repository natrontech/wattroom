package geo_test

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"flag"
	"io"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/natrontech/wattroom/server/internal/geo"
	"github.com/natrontech/wattroom/server/internal/geo/geotest"
	"github.com/natrontech/wattroom/server/internal/road"
)

var update = flag.Bool("update", false, "rewrite the golden place")

// goldenPath is the made-up country as it is sent. web/src/lib/world/real's
// tests read it and build a world from it.
const goldenPath = "../protocol/testdata/place-golden.bin.gz"

func country(t *testing.T) *geo.Map {
	t.Helper()
	dir := t.TempDir()
	if err := geotest.Write(dir); err != nil {
		t.Fatal(err)
	}
	m, err := geo.NewSource(dir).Map()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	return m
}

func ridden() geo.Route {
	shape, lengthM, heights := geotest.Route()
	return geo.Route{Shape: shape, LengthM: lengthM, Heights: heights, HiddenM: 1000}
}

type grid struct {
	Side   float64
	H, C   int
	Blocks []int
}

type told struct {
	LengthM, FromM, StepM float64
	StartM, RoadM, DatumM float64
	Line                  []int
	Bridges, Tunnels      [][2]float64
	Lakes                 []struct {
		Level float64
		Shore []int
	}
	Runs, DistantRuns []struct {
		Course []int
		Wide   []float64
		Levels []float64
	}
	DistantLakes []struct{ Shore []int }
	Strips       []struct {
		Wide float64
		Line []int
	}
	Airfields []struct {
		Name string
		X, Z float64
	}
	Streets, Distant []struct {
		Class  int
		Bridge bool
		Line   []int
	}
	Villages  []struct{ Name string }
	Near, Far grid
	Houses    int
	body      []byte
}

func read(t *testing.T, raw []byte) told {
	t.Helper()
	n := binary.LittleEndian.Uint32(raw)
	var out told
	if err := json.Unmarshal(raw[4:4+n], &out); err != nil {
		t.Fatal(err)
	}
	out.body = raw[4+n:]
	near, far := len(out.Near.Blocks)/2, len(out.Far.Blocks)/2
	if want := near*(2*out.Near.H*out.Near.H+out.Near.C*out.Near.C) + far*(2*out.Far.H*out.Far.H+out.Far.C*out.Far.C) + 15*out.Houses; len(out.body) != want {
		t.Fatalf("%d bytes of grids and houses, want %d", len(out.body), want)
	}
	return out
}

func points(dm []int) (out [][2]float64) {
	x, z := 0, 0
	for i := 0; i < len(dm); i += 2 {
		x, z = x+dm[i], z+dm[i+1]
		out = append(out, [2]float64{float64(x) / 10, float64(z) / 10})
	}
	return out
}

func TestAPlaceStandsWhereTheMapHasIt(t *testing.T) {
	m, r := country(t), ridden()
	p, err := m.Place(t.Context(), r)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := p.Encode(0, r.LengthM)
	if err != nil {
		t.Fatal(err)
	}
	got := read(t, raw)

	line := points(got.Line)
	if len(line) != int(math.Round(r.LengthM/10))+1 {
		t.Fatalf("%d points for %.0f m", len(line), r.LengthM)
	}
	// The ride was recorded up to 4 m off the road; between its ends it is drawn on it.
	mid := line[len(line)/2]
	for _, q := range line[300 : len(line)-300] {
		if off := math.Abs(q[1] - mid[1] - geotest.RoadZ(q[0]-mid[0])); off > 1.5 {
			t.Fatalf("the road lies %.1f m off the map's at %.0f m east", off, q[0]-mid[0])
		}
	}
	if len(got.Bridges) != 1 || math.Abs(got.Bridges[0][1]-got.Bridges[0][0]-83) > 25 {
		t.Errorf("bridges %v, want the one of some 80 m", got.Bridges)
	}
	if len(got.Lakes) != 1 || math.Abs(got.Lakes[0].Level-(geotest.LakeLevel+12)) > 3 {
		t.Errorf("lakes %+v, want one 12 m over the survey, as the ride is", got.Lakes)
	}
	if len(got.Runs) != 3 || len(got.Runs[0].Levels) != len(got.Runs[0].Wide) || len(got.Runs[0].Levels) == 0 || got.Runs[2].Levels != nil {
		t.Errorf("%d waters run, want two rivers with their levels and a brook", len(got.Runs))
	}
	if len(got.Villages) != 1 || got.Villages[0].Name != geotest.Village {
		t.Errorf("villages %v", got.Villages)
	}
	// In pieces, where a tile's edge cuts them.
	length := map[int]float64{}
	for _, s := range got.Streets {
		l := points(s.Line)
		for i := 1; i < len(l); i++ {
			length[s.Class] += math.Hypot(l[i][0]-l[i-1][0], l[i][1]-l[i-1][1])
		}
	}
	if len(length) != 2 || math.Abs(length[3]-421) > 15 || math.Abs(length[5]-187) > 15 {
		t.Errorf("metres of street by class %v, want 421 of residential, 187 of track, and none of the road itself", length)
	}
	// The two motorways, each but for what lies near the road or its end.
	far := 0.0
	for _, s := range got.Distant {
		l := points(s.Line)
		for i, q := range l {
			if i > 0 {
				far += math.Hypot(q[0]-l[i-1][0], q[1]-l[i-1][1])
			}
			for _, on := range line {
				if d := math.Hypot(q[0]-on[0], q[1]-on[1]); d < 990 {
					t.Fatalf("a distant road lies %.0f m from the road", d)
				}
			}
		}
		if s.Class != 1 {
			t.Errorf("a distant road of class %d, want a motorway", s.Class)
		}
	}
	if far < 18_000 || far > 23_000 {
		t.Errorf("%.0f m of distant roads, want the 24 km less what is near", far)
	}
	// Twelve houses, the church, the flats, the barn and the airfield's hangar; not the one by the road's end.
	if got.Houses != 16 {
		t.Errorf("%d houses, want 16", got.Houses)
	}
	kinds := map[byte]int{}
	for _, k := range got.body[len(got.body)-got.Houses:] {
		kinds[k]++
	}
	if kinds[1] != 12 || kinds[2] != 1 || kinds[3] != 1 || kinds[4] != 1 || kinds[5] != 1 {
		t.Errorf("kinds %v, want 12 houses, a barn, a block of flats, a hangar and a church", kinds)
	}

	// The same bytes the browser's tests read.
	if *update {
		var b bytes.Buffer
		z, _ := gzip.NewWriterLevel(&b, gzip.BestCompression)
		_, _ = z.Write(raw)
		_ = z.Close()
		if err := os.WriteFile(goldenPath, b.Bytes(), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	packed, err := os.ReadFile(goldenPath)
	if err != nil {
		t.Fatalf("%v (run with -update to write it)", err)
	}
	z, err := gzip.NewReader(bytes.NewReader(packed))
	if err != nil {
		t.Fatal(err)
	}
	if want, err := io.ReadAll(z); err != nil || !bytes.Equal(want, raw) {
		t.Errorf("the place is not the golden one (%v): run with -update, and then web/src/lib/world/real's tests", err)
	}
}

func covers(g grid, body []byte) []byte {
	n := len(g.Blocks) / 2
	return body[2*n*g.H*g.H : n*(2*g.H*g.H+g.C*g.C)]
}

// The country is meadow from end to end: a bare cell is one whose tile was never read.
func TestNoGroundIsToldAsBare(t *testing.T) {
	m, r := country(t), ridden()
	p, err := m.Place(t.Context(), r)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := p.Encode(0, r.LengthM)
	if err != nil {
		t.Fatal(err)
	}
	got := read(t, raw)
	if n := bytes.Count(covers(got.Near, got.body), []byte{0}); n > 0 {
		t.Errorf("%d cells of the near ground are bare", n)
	}
}

// Water is one course from the near land into the far, as wide as its own
// banks; a far lake has a shore, and a field its runway and its name.
func TestTheFarLandHasItsWaterAndItsAirfield(t *testing.T) {
	m, r := country(t), ridden()
	p, err := m.Place(t.Context(), r)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := p.Encode(0, r.LengthM)
	if err != nil {
		t.Fatal(err)
	}
	got := read(t, raw)
	line := points(got.Line)
	mid := line[len(line)/2]
	east := func(q [2]float64) float64 { return q[0] - mid[0] }

	brook := got.Runs[2]
	c := points(brook.Course)
	if math.Abs(east(c[0])-geotest.BrookX) > 10 || c[0][1]-c[len(c)-1][1] > -500 {
		t.Errorf("the brook runs from %v to %v, want it through its pipe under the road", c[0], c[len(c)-1])
	}
	end := c[len(c)-1]
	for _, d := range got.DistantRuns {
		q := points(d.Course)
		if math.Abs(east(q[0])-geotest.BroadX) < 20 {
			if w := d.Wide[len(d.Wide)/2]; math.Abs(w-geotest.BroadM) > 6 {
				t.Errorf("the far river is %.0f m wide, want %.0f", w, geotest.BroadM)
			}
		}
		// The brook's far half: on from where the near one stops, and no wider for the river it runs into.
		if math.Hypot(q[0][0]-end[0], q[0][1]-end[1]) < 30 {
			for _, w := range d.Wide {
				if w > 3 {
					t.Errorf("the brook is %.0f m wide at its mouth", w)
				}
			}
			end = [2]float64{}
		}
	}
	if end != [2]float64{} {
		t.Error("the brook stops where the near land does")
	}
	if len(got.DistantRuns) != 4 {
		t.Errorf("%d far waters run, want two rivers, one of them both ways, and the brook", len(got.DistantRuns))
	}
	if len(got.DistantLakes) != 2 {
		t.Errorf("%d lakes on the map, want the near one and the far", len(got.DistantLakes))
	}
	if len(got.Airfields) != 1 || got.Airfields[0].Name != geotest.Airfield {
		t.Errorf("airfields %v, want the one in sight", got.Airfields)
	}
	if len(got.Strips) != 2 || got.Strips[0].Wide != 25 || got.Strips[1].Wide != 12 {
		t.Fatalf("strips %+v, want a runway and a taxiway", got.Strips)
	}
	q := points(got.Strips[0].Line)
	if l := math.Hypot(q[len(q)-1][0]-q[0][0], q[len(q)-1][1]-q[0][1]); math.Abs(l-geotest.RunwayM) > 10 {
		t.Errorf("a runway of %.0f m, want %.0f", l, geotest.RunwayM)
	}
}

// What a crew is sent ends at the anchors, and nobody, the owner included, is
// told what stands within 1,000 m of an end, or where in its square it lies.
func TestNothingIsToldOfTheEnds(t *testing.T) {
	m, r := country(t), ridden()
	p, err := m.Place(t.Context(), r)
	if err != nil {
		t.Fatal(err)
	}
	whole, err := p.Encode(0, r.LengthM)
	if err != nil {
		t.Fatal(err)
	}
	ends := points(read(t, whole).Line)
	first, last := ends[0], ends[len(ends)-1]
	raw, err := p.Encode(1000, r.LengthM-1000)
	if err != nil {
		t.Fatal(err)
	}
	got := read(t, raw)
	if got.FromM < 1000 || got.FromM > 1011 || len(got.Line)/2 > len(ends)-200 {
		t.Errorf("a crew's road starts at %.0f m and has %d points of %d", got.FromM, len(got.Line)/2, len(ends))
	}
	if got.StartM != 1000 || got.RoadM != r.LengthM-2000 || math.Abs(got.DatumM-412) > 60 {
		t.Errorf("a crew's road starts at %.0f m, %.0f long, its heights from %.0f m", got.StartM, got.RoadM, got.DatumM)
	}
	off := func(what string, q [2]float64, least float64) {
		for _, e := range [][2]float64{first, last} {
			if d := math.Hypot(q[0]-e[0], q[1]-e[1]); d < least {
				t.Errorf("%s is told %.0f m from an end", what, d)
			}
		}
	}
	for _, s := range append(got.Streets, got.Distant...) {
		for _, q := range points(s.Line) {
			off("a street", q, 1000)
		}
	}
	for _, s := range append(got.Runs, got.DistantRuns...) {
		for _, q := range points(s.Course) {
			off("water", q, 1000)
		}
	}
	for _, s := range got.DistantLakes {
		for _, q := range points(s.Shore) {
			off("a far lake", q, 1000)
		}
	}
	for _, s := range got.Strips {
		for _, q := range points(s.Line) {
			off("a runway", q, 1000)
		}
	}
	for _, s := range got.Airfields {
		off("an airfield", [2]float64{s.X, s.Z}, 1000)
	}
	for _, sheet := range []grid{got.Near, got.Far} {
		if len(sheet.Blocks) < 20 {
			t.Errorf("only %d blocks of %.0f m are told of the road's middle", len(sheet.Blocks)/2, sheet.Side)
		}
		for i := 0; i < len(sheet.Blocks); i += 2 {
			x, z := float64(sheet.Blocks[i])*sheet.Side, float64(sheet.Blocks[i+1])*sheet.Side
			for _, e := range [][2]float64{first, last} {
				dx, dz := max(0, x-e[0], e[0]-x-sheet.Side), max(0, z-e[1], e[1]-z-sheet.Side)
				if math.Hypot(dx, dz) < 1000 {
					t.Errorf("a block of %.0f m is told, %.0f m from an end", sheet.Side, math.Hypot(dx, dz))
				}
			}
		}
	}
}

// Two doors in one square of the map: the ground told is the same from either,
// so what is missing says which square and not which door.
func TestTwoDoorsInOneSquareHideAlike(t *testing.T) {
	m := country(t)
	told := func(skip int) (out [][2]float64) {
		r := ridden()
		// The same road left from another door further along it: the same metres hidden is what differs.
		r.Shape, r.Heights = r.Shape[skip:], r.Heights[skip:]
		r.LengthM *= float64(len(r.Shape)-1) / float64(len(r.Shape)+skip-1)
		p, err := m.Place(t.Context(), r)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := p.Encode(1000, r.LengthM-1000)
		if err != nil {
			t.Fatal(err)
		}
		got := read(t, raw)
		for i := 0; i < len(got.Near.Blocks); i += 2 {
			out = append(out, [2]float64{float64(got.Near.Blocks[i]), float64(got.Near.Blocks[i+1])})
		}
		return out
	}
	// 20 m apart: the frame moves by ten, the blocks told do not change.
	a, b := told(0), told(2)
	if len(a) != len(b) {
		t.Errorf("%d blocks from one door and %d from the next", len(a), len(b))
	}
}

func TestARouteTheMapCannotShow(t *testing.T) {
	m, r := country(t), ridden()
	far := r
	far.Shape = []road.LatLon{{Lat: -48.9, Lon: -123.4}, {Lat: -48.8, Lon: -123.4}}
	if _, err := m.Place(t.Context(), far); !errors.Is(err, geo.ErrOutside) {
		t.Errorf("off the map: %v", err)
	}
	short := r
	short.Shape, short.Heights, short.LengthM = r.Shape[:180], r.Heights[:180], 1800
	if _, err := m.Place(t.Context(), short); !errors.Is(err, geo.ErrHidden) {
		t.Errorf("all hidden ends: %v", err)
	}
	// Would have the whole map read: a line that wanders, for a road that does not.
	wanders := r
	wanders.Shape = nil
	for i := range r.Shape {
		wanders.Shape = append(wanders.Shape, r.Shape[i*7%len(r.Shape)])
	}
	if _, err := m.Place(t.Context(), wanders); !errors.Is(err, geo.ErrOutside) {
		t.Errorf("a shape that is not its road's: %v", err)
	}
	ctx, stop := context.WithCancel(t.Context())
	stop()
	if _, err := m.Place(ctx, r); !errors.Is(err, context.Canceled) {
		t.Errorf("given up on: %v", err)
	}
}

func TestAMapIsNoticedWhenItArrives(t *testing.T) {
	dir := t.TempDir()
	s := geo.NewSource(dir)
	if _, err := s.Map(); !errors.Is(err, geo.ErrNoMap) {
		t.Fatalf("an empty directory: %v", err)
	}
	if err := geotest.Write(dir); err != nil {
		t.Fatal(err)
	}
	first, err := s.Map()
	if err != nil {
		t.Fatal(err)
	}
	if again, _ := s.Map(); again != first {
		t.Error("an unchanged map was opened twice")
	}
	if err := os.WriteFile(filepath.Join(dir, geo.TilesFile), []byte("half a download"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Map(); err == nil {
		t.Error("a broken file opened")
	}
}
