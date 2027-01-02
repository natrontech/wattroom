package geo

import (
	"encoding/binary"
	"encoding/json"
	"math"
	"sort"
)

// The form a place is sent in: a length, that many bytes of JSON, then the
// arrays the JSON counts, packed end to end. Grids are most of a place, and as
// JSON they would be ten times the bytes. $lib/world/real/data.ts reads it.
//
//	u32  length of the JSON
//	...  the JSON (head)
//	...  for near and then far, every block in the JSON's order:
//	       heights, then covers, each as one array for the whole sheet
//	...  houses: x, z, long, wide, turn, high, kind, each as one array
//
// A height is in decimetres over −500 m, less what its west, north and
// north-west neighbours foretell, as two planes of bytes, low and then high:
// gzip halves them that way.
type head struct {
	V       int     `json:"v"`
	LengthM float64 `json:"lengthM"`
	// StartM and RoadM are the reader's own road: the metre of the owner's it
	// starts at, and its length. DatumM is the height its heights count from, 0
	// for the owner, whose are the sea's. DriftM and Loop are Place's.
	StartM float64 `json:"startM"`
	RoadM  float64 `json:"roadM"`
	DatumM float64 `json:"datumM"`
	DriftM float64 `json:"driftM"`
	Loop   bool    `json:"loop"`
	// FromM and StepM are the line's: its first point's metre on the owner's
	// road, and the metres between its points.
	FromM   float64      `json:"fromM"`
	StepM   float64      `json:"stepM"`
	Line    []int        `json:"line"`
	Bridges [][2]float64 `json:"bridges"`
	Tunnels [][2]float64 `json:"tunnels"`
	Lakes   []lakeJSON   `json:"lakes"`
	Runs    []runJSON    `json:"runs"`
	Streets []streetJSON `json:"streets"`
	// Distant are main roads farther off than Streets, for the map, and
	// DistantRuns and DistantLakes the water.
	Distant      []streetJSON `json:"distant"`
	DistantRuns  []runJSON    `json:"distantRuns"`
	DistantLakes []lakeJSON   `json:"distantLakes"`
	Strips       []stripJSON  `json:"strips"`
	Airfields    []nameJSON   `json:"airfields"`
	Names        []nameJSON   `json:"villages"`
	Near         sheetJSON    `json:"near"`
	Far          sheetJSON    `json:"far"`
	Houses       int          `json:"houses"`
}

type lakeJSON struct {
	Level   float64 `json:"level"`
	Shore   []int   `json:"shore"`
	Islands [][]int `json:"islands,omitempty"`
}

type runJSON struct {
	Course []int     `json:"course"`
	Wide   []float64 `json:"wide"`
	Levels []float64 `json:"levels,omitempty"`
}

type streetJSON struct {
	Class  class `json:"class"`
	Bridge bool  `json:"bridge,omitempty"`
	Line   []int `json:"line"`
}

// stripJSON is a runway or a taxiway.
type stripJSON struct {
	Wide float64 `json:"wide"`
	Line []int   `json:"line"`
}

type nameJSON struct {
	Name string  `json:"name"`
	M    float64 `json:"m,omitempty"`
	X    float64 `json:"x"`
	Z    float64 `json:"z"`
}

type sheetJSON struct {
	Side   float64 `json:"side"`
	H      int     `json:"h"`
	C      int     `json:"c"`
	Blocks []int   `json:"blocks"`
}

// dm is a line in whole decimetres, each point after the first as the step to it.
func dm(l []pt) []int {
	out := make([]int, 0, 2*len(l))
	var x, z int
	for _, p := range l {
		a, b := int(math.Round(p.x*10)), int(math.Round(p.z*10))
		out = append(out, a-x, b-z)
		x, z = a, b
	}
	return out
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }

func round1s(v []float64) []float64 {
	out := make([]float64, len(v))
	for i, x := range v {
		out[i] = round1(x)
	}
	return out
}

// Encode packs a place for a road that is this one from fromM to toM: the
// whole of it, or the crew's cut (road.Road.Cut). What stands beside it is the
// same either way.
func (p *Place) Encode(fromM, toM float64) ([]byte, error) {
	last := len(p.road.line) - 1
	step := p.ride.LengthM / float64(last)
	datum := 0.0
	if fromM > 0 {
		datum = p.ride.heightAt(fromM)
	}
	a := min(max(int(math.Ceil(fromM/step-1e-6)), 0), last)
	b := min(max(int(math.Floor(toM/step+1e-6)), a), last)
	scaled := func(s [][2]float64) [][2]float64 {
		out := make([][2]float64, 0, len(s))
		for _, v := range s {
			out = append(out, [2]float64{round1(v[0] / stepM * step), round1(v[1] / stepM * step)})
		}
		return out
	}
	h := head{
		V: 1, LengthM: p.ride.LengthM, StartM: fromM, RoadM: toM - fromM, DatumM: round1(datum*10) / 10,
		DriftM: p.driftM, Loop: p.loop, FromM: float64(a) * step, StepM: step,
		Line: dm(p.road.line[a : b+1]), Bridges: scaled(p.road.bridges), Tunnels: scaled(p.road.tunnels),
		Lakes: lakesJSON(p.lakes), Runs: runsJSON(p.runs), DistantLakes: lakesJSON(p.distantLakes), DistantRuns: runsJSON(p.distantRuns),
		Strips: make([]stripJSON, 0, len(p.strips)), Airfields: make([]nameJSON, 0, len(p.airfields)),
		Streets: make([]streetJSON, 0, len(p.streets)), Distant: make([]streetJSON, 0, len(p.distant)), Names: make([]nameJSON, 0, len(p.villages)),
		Near: p.near.json(), Far: p.far.json(), Houses: len(p.houses),
	}
	for _, s := range p.strips {
		h.Strips = append(h.Strips, stripJSON{Wide: round1(s.wide), Line: dm(s.line)})
	}
	for _, v := range p.airfields {
		h.Airfields = append(h.Airfields, nameJSON{Name: v.name, X: round1(v.at.x), Z: round1(v.at.z)})
	}
	for _, s := range p.streets {
		h.Streets = append(h.Streets, streetJSON{Class: s.class, Bridge: s.bridge, Line: dm(s.line)})
	}
	for _, s := range p.distant {
		h.Distant = append(h.Distant, streetJSON{Class: s.class, Line: dm(s.line)})
	}
	for _, v := range p.villages {
		h.Names = append(h.Names, nameJSON{Name: v.name, M: round1(v.m / stepM * step), X: round1(v.at.x), Z: round1(v.at.z)})
	}
	text, err := json.Marshal(h)
	if err != nil {
		return nil, err
	}
	out := binary.LittleEndian.AppendUint32(nil, uint32(len(text))) //nolint:gosec // a few hundred kilobytes
	out = append(out, text...)
	out = p.near.pack(out)
	out = p.far.pack(out)
	return packHouses(out, p.houses), nil
}

func lakesJSON(list []lake) []lakeJSON {
	out := make([]lakeJSON, 0, len(list))
	for _, l := range list {
		j := lakeJSON{Level: round1(l.level), Shore: dm(l.shore)}
		for _, i := range l.islands {
			j.Islands = append(j.Islands, dm(i))
		}
		out = append(out, j)
	}
	return out
}

func runsJSON(list []run) []runJSON {
	out := make([]runJSON, 0, len(list))
	for _, r := range list {
		out = append(out, runJSON{Course: dm(r.course), Wide: round1s(r.wide), Levels: round1s(r.levels)})
	}
	return out
}

func (s *sheet) json() sheetJSON {
	j := sheetJSON{Side: s.side, H: s.h, C: s.c, Blocks: make([]int, 0, 2*len(s.order))}
	for _, b := range s.order {
		j.Blocks = append(j.Blocks, b[0], b[1])
	}
	return j
}

func (s *sheet) pack(out []byte) []byte {
	n := s.h * s.h
	low, high := make([]byte, 0, n*len(s.order)), make([]byte, 0, n*len(s.order))
	v := make([]uint16, n)
	for _, b := range s.order {
		for i, h := range s.height[b] {
			v[i] = uint16(min(max(math.Round((h+500)*10), 0), math.MaxUint16))
		}
		for j := range s.h {
			for i := range s.h {
				var guess uint16
				switch k := j*s.h + i; {
				case i > 0 && j > 0:
					guess = v[k-1] + v[k-s.h] - v[k-s.h-1]
				case i > 0:
					guess = v[k-1]
				case j > 0:
					guess = v[k-s.h]
				}
				d := v[j*s.h+i] - guess
				low, high = append(low, byte(d)), append(high, byte(d>>8)) //nolint:gosec // its two halves
			}
		}
	}
	out = append(append(out, low...), high...)
	for _, b := range s.order {
		out = append(out, s.cover[b]...)
	}
	return out
}

func packHouses(out []byte, houses []house) []byte {
	list := append([]house(nil), houses...)
	// Neighbours side by side: their steps are small, and a block's are read together.
	// A row of houses shares its x but for a float's last digits, which differ by
	// processor: the order goes by what is sent.
	sort.SliceStable(list, func(i, j int) bool {
		a, b := list[i].at, list[j].at
		a, b = pt{math.Round(a.x * 10), math.Round(a.z * 10)}, pt{math.Round(b.x * 10), math.Round(b.z * 10)}
		if p, q := math.Floor(a.z/10/nearSide), math.Floor(b.z/10/nearSide); p != q {
			return p < q
		}
		if a.x != b.x {
			return a.x < b.x
		}
		return a.z < b.z
	})
	for _, get := range []func(h house) float64{
		func(h house) float64 { return h.at.x }, func(h house) float64 { return h.at.z },
	} {
		was := int32(0)
		for _, h := range list {
			v := int32(math.Round(get(h) * 10))
			out = binary.LittleEndian.AppendUint32(out, uint32(v-was)) //nolint:gosec // two's complement
			was = v
		}
	}
	for _, get := range []func(h house) float64{
		func(h house) float64 { return h.long }, func(h house) float64 { return h.wide },
	} {
		for _, h := range list {
			out = binary.LittleEndian.AppendUint16(out, uint16(min(math.Round(get(h)*10), math.MaxUint16)))
		}
	}
	for _, get := range []func(h house) float64{
		func(h house) float64 { return math.Mod(h.turn/math.Pi*256, 256) },
		func(h house) float64 { return min(h.high*4, 255) },
		func(h house) float64 { return float64(h.kind) },
	} {
		for _, h := range list {
			out = append(out, byte(get(h)))
		}
	}
	return out
}
