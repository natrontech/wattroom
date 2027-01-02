// Package geotest is a made-up country in the middle of the Atlantic, written
// as the two map files a server reads (geo.TilesFile, geo.GroundFile): a road
// with a bridge, a hamlet, a wood, a river and a lake, each where a test can
// look for it. No test reads a real place.
package geotest

import (
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"errors"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"sort"
	"sync"

	"github.com/natrontech/wattroom/server/internal/geo"
	"github.com/natrontech/wattroom/server/internal/road"
)

// The country's middle, and the metres a degree of it is.
const (
	lat0, lon0 = 10.0, -40.0
	perLat     = 40_075_016.686 / 360
	// Half is how far the road runs east and west of the middle.
	Half = 5000.0
	// BridgeX is where the river passes under it, flowing south.
	BridgeX = -580.0
	// LakeLevel is the lake's, and LakeX the road's metre east it lies south of.
	LakeLevel = 392.0
	LakeX     = 1200.0
	// Village is the hamlet's name, at the middle.
	Village = "Meerwil"
	// Airfield is the one in sight, its runway RunwayM long, by the road's metre
	// east RunwayX.
	Airfield = "Flugfeld Meerwil"
	RunwayX  = 2400.0
	RunwayM  = 1500.0
	// BrookX is where a brook runs under the road in a pipe, on its way to a
	// river BroadM wide that starts half a kilometre south of it at BroadX.
	BrookX = 2500.0
	BroadX = 3000.0
	BroadM = 60.0
)

// At is a point of the country, metres east and south of its middle.
func At(x, z float64) road.LatLon {
	return road.LatLon{Lat: lat0 - z/perLat, Lon: lon0 + x/(perLat*math.Cos(lat0*math.Pi/180))}
}

// RoadZ is how far south of the middle the road runs at x.
func RoadZ(x float64) float64 { return 250 * math.Sin(x/900) }

func bump(d, r float64) float64 { return math.Exp(-d * d / (r * r)) }

// deck is the land as the road lies on it: a slope, and a hill beside it.
func deck(x, z float64) float64 {
	return 400 + 0.01*x + 160*bump(math.Hypot(x-600, z+1900), 900)
}

func lakeRect() (x0, z0, x1, z1 float64) {
	z := RoadZ(LakeX)
	return LakeX - 300, z + 90, LakeX + 300, z + 490
}

// ground is the land as a survey has it: the river's valley cut in, the lake flat.
func ground(x, z float64) float64 {
	h := deck(x, z) - 9*bump(x-BridgeX, 40)
	x0, z0, x1, z1 := lakeRect()
	off := math.Hypot(max(0, x0-x, x-x1), max(0, z0-z, z-z1))
	t := min(1, off/80)
	return LakeLevel + (h-LakeLevel)*t*t*(3-2*t)
}

// Route is a ride down the road as a bike computer keeps it: a few metres off
// it, its heights twelve metres out.
func Route() (shape []road.LatLon, lengthM float64, heights []float64) {
	var x0, z0 float64
	for i := 0; i <= int(2*Half/10); i++ {
		x := -Half + float64(i)*10
		z := RoadZ(x) + 4*math.Sin(x/130)
		shape = append(shape, At(x, z))
		heights = append(heights, deck(x, RoadZ(x))+12)
		if i > 0 {
			lengthM += math.Hypot(x-x0, z-z0)
		}
		x0, z0 = x, z
	}
	return shape, lengthM, heights
}

type xz struct{ x, z float64 }

type feature struct {
	layer string
	id    uint64
	kind  uint64 // 1 a point, 2 a line, 3 an area
	tags  map[string]any
	line  []xz
	// boxed is an area cut at every tile's edge, its line two corners.
	boxed bool
}

func rect(x0, z0, x1, z1 float64) []xz { return []xz{{x0, z0}, {x1, z1}} }

// turned is a house: its middle, its two sides, its turn.
func turned(x, z, long, wide, turn float64) []xz {
	s, c := math.Sincos(turn)
	out := make([]xz, 0, 4)
	for _, k := range [4][2]float64{{-1, -1}, {1, -1}, {1, 1}, {-1, 1}} {
		u, v := k[0]*long/2, k[1]*wide/2
		out = append(out, xz{x + u*c - v*s, z + u*s + v*c})
	}
	return out
}

func country() []feature {
	var all []feature
	add := func(layer string, kind uint64, line []xz, boxed bool, tags map[string]any) {
		all = append(all, feature{layer: layer, id: uint64(len(all) + 1), kind: kind, tags: tags, line: line, boxed: boxed})
	}
	along := func(from, to float64) (out []xz) {
		for x := from; x < to; x += 40 {
			out = append(out, xz{x, RoadZ(x)})
		}
		return append(out, xz{to, RoadZ(to)})
	}
	for _, r := range []struct {
		from, to float64
		bridge   bool
	}{{-Half, BridgeX - 40, false}, {BridgeX - 40, BridgeX + 40, true}, {BridgeX + 40, Half, false}} {
		tags := map[string]any{"kind": "major_road", "kind_detail": "secondary"}
		if r.bridge {
			tags["is_bridge"] = true
		}
		add("roads", 2, along(r.from, r.to), false, tags)
	}
	z := RoadZ(0)
	add("roads", 2, []xz{{0, z}, {20, z - 200}, {0, z - 420}}, false, map[string]any{"kind": "minor_road", "kind_detail": "residential"})
	add("roads", 2, []xz{{-1400, RoadZ(-1400)}, {-1450, RoadZ(-1400) - 180}}, false, map[string]any{"kind": "path", "kind_detail": "track"})
	// A motorway off to the south, and one past the road's west end, where nobody is told of it.
	for _, l := range [][]xz{{{-6000, 3000}, {6000, 3000}}, {{-Half, -6000}, {-Half, 6000}}} {
		add("roads", 2, l, false, map[string]any{"kind": "highway", "kind_detail": "motorway"})
	}
	add("water", 2, []xz{{BridgeX, -4000}, {BridgeX + 5, 0}, {BridgeX, 4000}}, false, map[string]any{"kind": "river"})
	x0, z0, x1, z1 := lakeRect()
	add("water", 3, rect(x0, z0, x1, z1), true, map[string]any{"kind": "lake"})
	// Out of the fine land's reach, and over the edge of a tile of the far land's.
	add("water", 3, rect(400, 5000, 1600, 5800), true, map[string]any{"kind": "water", "kind_detail": "lake"})
	add("water", 3, rect(BroadX-BroadM/2, 600, BroadX+BroadM/2, 4500), true, map[string]any{"kind": "water", "kind_detail": "river"})
	add("water", 2, []xz{{BroadX, 600}, {BroadX, 4500}}, false, map[string]any{"kind": "river"})
	b := RoadZ(BrookX)
	add("water", 2, []xz{{BrookX, b - 280}, {BrookX, b - 12}}, false, map[string]any{"kind": "stream"})
	add("water", 2, []xz{{BrookX, b - 12}, {BrookX, b + 12}}, false, map[string]any{"kind": "stream", "is_tunnel": true})
	add("water", 2, []xz{{BrookX, b + 12}, {BrookX + 20, b + 250}, {BroadX, 700}}, false, map[string]any{"kind": "stream"})
	// An airfield north of the road, and one by its west end, where nobody is told of it.
	for _, f := range []struct {
		name string
		x, z float64
	}{{Airfield, RunwayX, RoadZ(RunwayX) - 600}, {"Flugfeld Westend", -Half, 300}} {
		half := RunwayM / 2
		if f.x < 0 {
			half = 250
		}
		add("landuse", 3, rect(f.x-half-50, f.z-120, f.x+half+50, f.z+60), true, map[string]any{"kind": "aerodrome"})
		add("roads", 2, []xz{{f.x - half, f.z}, {f.x + half, f.z}}, false, map[string]any{"kind": "aeroway", "kind_detail": "runway"})
		add("roads", 2, []xz{{f.x, f.z}, {f.x, f.z + 50}, {f.x + 200, f.z + 50}}, false, map[string]any{"kind": "aeroway", "kind_detail": "taxiway"})
		add("pois", 1, []xz{{f.x, f.z + 40}}, false, map[string]any{"kind": "aerodrome", "name": f.name})
	}
	add("buildings", 3, turned(RunwayX, RoadZ(RunwayX)-560, 28, 18, 0), false, map[string]any{"kind": "building"})
	add("landuse", 3, rect(-9000, -9000, 9000, 9000), true, map[string]any{"kind": "meadow"})
	add("landuse", 3, rect(-2000, RoadZ(-1500)-700, -1000, RoadZ(-1500)-60), true, map[string]any{"kind": "forest"})
	add("landuse", 3, rect(-60, z-450, 120, z+60), true, map[string]any{"kind": "residential"})
	for i := range 12 {
		at, side := z-40-float64(i)*30, 1.0
		if i%2 == 1 {
			side = -1
		}
		add("buildings", 3, turned(10+side*20, at, 13, 9, 0.2*side), false, map[string]any{"kind": "building"})
	}
	add("buildings", 3, turned(70, RoadZ(70)-45, 28, 12, 0.3), false, map[string]any{"kind": "building"})
	add("pois", 1, []xz{{70, RoadZ(70) - 45}}, false, map[string]any{"kind": "place_of_worship", "kind_detail": "christian"})
	add("buildings", 3, turned(-130, RoadZ(-130)+50, 24, 14, 0), false, map[string]any{"kind": "building", "height": 18.0})
	add("buildings", 3, turned(-1200, RoadZ(-1200)+60, 30, 14, 0.5), false, map[string]any{"kind": "building"})
	add("places", 1, []xz{{20, z - 60}}, false, map[string]any{"kind": "locality", "kind_detail": "village", "name": Village})
	// By the road's west end, where nobody is told of it.
	add("buildings", 3, turned(-Half+40, RoadZ(-Half)+30, 12, 9, 0), false, map[string]any{"kind": "building"})
	return all
}

// Write puts the country's map into dir.
func Write(dir string) error {
	both, err := files()
	for name, b := range both {
		err = errors.Join(err, os.WriteFile(filepath.Join(dir, name), b, 0o600))
	}
	return err
}

// files are drawn once: a second or so of hills.
var files = sync.OnceValues(draw)

func draw() (map[string][]byte, error) {
	tiles := map[[3]int][]byte{}
	for _, z := range []int{12, 15} {
		byTile := map[[3]int][]feature{}
		for _, f := range country() {
			lo, hi := f.line[0], f.line[0]
			for _, p := range f.line {
				lo, hi = xz{min(lo.x, p.x), min(lo.z, p.z)}, xz{max(hi.x, p.x), max(hi.z, p.z)}
			}
			ax, ay := tile(lo, z)
			bx, by := tile(hi, z)
			for y := int(ay); y <= int(by); y++ {
				for x := int(ax); x <= int(bx); x++ {
					byTile[[3]int{z, x, y}] = append(byTile[[3]int{z, x, y}], f)
				}
			}
		}
		for at, list := range byTile {
			tiles[at] = encode(at, list)
		}
	}
	heights := map[[3]int][]byte{}
	for _, z := range []int{11, 12} {
		ax, ay := tile(xz{-17_000, -17_000}, z)
		bx, by := tile(xz{17_000, 17_000}, z)
		for y := int(ay); y <= int(by); y++ {
			for x := int(ax); x <= int(bx); x++ {
				b, err := terrarium(z, x, y)
				if err != nil {
					return nil, err
				}
				heights[[3]int{z, x, y}] = b
			}
		}
	}
	return map[string][]byte{
		geo.TilesFile: archive(tiles, 15, true), geo.GroundFile: archive(heights, 12, false),
	}, nil
}

// tile is where a point lies on the web map at a zoom, in tiles.
func tile(p xz, z int) (x, y float64) {
	ll := At(p.x, p.z)
	s, n := math.Sin(ll.Lat*math.Pi/180), float64(int(1)<<z)
	return (ll.Lon/360 + 0.5) * n, (0.5 - math.Log((1+s)/(1-s))/(4*math.Pi)) * n
}

const extent = 4096

func encode(at [3]int, list []feature) []byte {
	layers := map[string][]feature{}
	var names []string
	for _, f := range list {
		if layers[f.layer] == nil {
			names = append(names, f.layer)
		}
		layers[f.layer] = append(layers[f.layer], f)
	}
	var out []byte
	for _, name := range names {
		var keys []string
		var values []any
		index := func(tags map[string]any) (out []byte) {
			ks := make([]string, 0, len(tags))
			for k := range tags {
				ks = append(ks, k)
			}
			sort.Strings(ks)
			for _, k := range ks {
				keys, values = append(keys, k), append(values, tags[k])
				out = binary.AppendUvarint(out, uint64(len(keys)-1))   //nolint:gosec // one was just added
				out = binary.AppendUvarint(out, uint64(len(values)-1)) //nolint:gosec // one was just added
			}
			return out
		}
		layer := field(nil, 1, []byte(name))
		for _, f := range layers[name] {
			g := geometry(at, f)
			id := f.id
			if at[0] < 15 {
				// As the map has it far out: another number in every tile.
				id += 1000 * uint64(at[1]%2+2*(at[2]%2)) //nolint:gosec // none is negative
			}
			b := binary.AppendUvarint([]byte{1 << 3}, id)
			b = field(b, 2, index(f.tags))
			b = binary.AppendUvarint(append(b, 3<<3), f.kind)
			layer = field(layer, 2, field(b, 4, g))
		}
		for _, k := range keys {
			layer = field(layer, 3, []byte(k))
		}
		for _, v := range values {
			layer = field(layer, 4, value(v))
		}
		layer = binary.AppendUvarint(append(layer, 5<<3), extent)
		out = field(out, 3, layer)
	}
	return out
}

func field(b []byte, num byte, data []byte) []byte {
	return append(binary.AppendUvarint(append(b, num<<3|2), uint64(len(data))), data...)
}

func value(v any) []byte {
	switch v := v.(type) {
	case string:
		return field(nil, 1, []byte(v))
	case float64:
		return binary.LittleEndian.AppendUint64([]byte{3<<3 | 1}, math.Float64bits(v))
	case bool:
		return []byte{7 << 3, 1}
	}
	return nil
}

func geometry(at [3]int, f feature) []byte {
	pts := make([][2]int, 0, 5)
	for _, p := range f.line {
		x, y := tile(p, at[0])
		pts = append(pts, [2]int{int(math.Round((x - float64(at[1])) * extent)), int(math.Round((y - float64(at[2])) * extent))})
	}
	if f.boxed {
		in := func(v int) int { return min(max(v, 0), extent) }
		a, b := pts[0], pts[1]
		pts = [][2]int{{in(a[0]), in(a[1])}, {in(b[0]), in(a[1])}, {in(b[0]), in(b[1])}, {in(a[0]), in(b[1])}}
	}
	zig := func(v int) uint64 { return uint64(v<<1) ^ uint64(v>>63) } //nolint:gosec // zigzag
	var out []byte
	var x, y int
	for i, p := range pts {
		switch i {
		case 0:
			out = binary.AppendUvarint(out, 1<<3|1)
		case 1:
			out = binary.AppendUvarint(out, uint64(len(pts)-1)<<3|2) //nolint:gosec // two at least
		}
		out = binary.AppendUvarint(binary.AppendUvarint(out, zig(p[0]-x)), zig(p[1]-y))
		x, y = p[0], p[1]
	}
	if f.kind == 3 {
		out = append(out, 1<<3|7)
	}
	return out
}

func terrarium(z, tx, ty int) ([]byte, error) {
	const px = 512
	n := float64(int(1) << z)
	img := image.NewNRGBA(image.Rect(0, 0, px, px))
	for j := range px {
		lat := math.Atan(math.Sinh(math.Pi*(1-2*(float64(ty)+(float64(j)+0.5)/px)/n))) * 180 / math.Pi
		for i := range px {
			lon := ((float64(tx)+(float64(i)+0.5)/px)/n - 0.5) * 360
			h := ground((lon-lon0)*perLat*math.Cos(lat0*math.Pi/180), (lat0-lat)*perLat) + 32768
			whole := int(h)
			img.SetNRGBA(i, j, color.NRGBA{uint8(whole >> 8), uint8(whole & 255), uint8((h - float64(whole)) * 256), 255}) //nolint:gosec // bytes of a height
		}
	}
	var b bytes.Buffer
	err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&b, img)
	return b.Bytes(), err
}

// archive writes PMTiles v3; nested lists its tiles in a leaf, as a big file does.
func archive(tiles map[[3]int][]byte, maxZoom byte, nested bool) []byte {
	type entry struct {
		id   uint64
		body []byte
	}
	list := make([]entry, 0, len(tiles))
	for at, b := range tiles {
		list = append(list, entry{hilbert(at[0], at[1], at[2]), b})
	}
	sort.Slice(list, func(i, j int) bool { return list[i].id < list[j].id })
	var data []byte
	dir := binary.AppendUvarint(nil, uint64(len(list)))
	var ids, runs, lengths, offsets []byte
	last := uint64(0)
	for i, e := range list {
		body := e.body
		if nested {
			body = packed(body)
		}
		ids, last = binary.AppendUvarint(ids, e.id-last), e.id
		runs = append(runs, 1)
		lengths = binary.AppendUvarint(lengths, uint64(len(body)))
		if i == 0 {
			offsets = append(offsets, 1)
		} else {
			offsets = append(offsets, 0)
		}
		data = append(data, body...)
	}
	dir = packed(append(append(append(append(dir, ids...), runs...), lengths...), offsets...))
	var leaf []byte
	if nested {
		leaf = dir
		root := binary.AppendUvarint([]byte{1}, list[0].id)
		root = binary.AppendUvarint(append(root, 0), uint64(len(leaf)))
		dir = packed(append(root, 1))
	}
	h := make([]byte, 127)
	copy(h, "PMTiles\x03")
	for at, v := range map[int]int{8: 127, 16: len(dir), 40: 127 + len(dir), 48: len(leaf), 56: 127 + len(dir) + len(leaf), 64: len(data)} {
		binary.LittleEndian.PutUint64(h[at:], uint64(v)) //nolint:gosec // a length
	}
	h[97], h[98], h[101] = 2, 1, maxZoom
	if nested {
		h[98] = 2
	}
	sw, ne := At(-30_000, 30_000), At(30_000, -30_000)
	for at, v := range map[int]float64{102: sw.Lon, 106: sw.Lat, 110: ne.Lon, 114: ne.Lat} {
		binary.LittleEndian.PutUint32(h[at:], uint32(int32(v*1e7))) //nolint:gosec // the format's signed field
	}
	return append(append(append(h, dir...), leaf...), data...)
}

func packed(b []byte) []byte {
	var out bytes.Buffer
	z := gzip.NewWriter(&out)
	_, _ = z.Write(b)
	_ = z.Close()
	return out.Bytes()
}

// hilbert is the format's tile id, by the textbook's turn of the square
// rather than geo's own.
func hilbert(z, x, y int) uint64 {
	d := 0
	for i := range z {
		d += 1 << (2 * i)
	}
	n := 1 << z
	for s := n / 2; s > 0; s /= 2 {
		rx, ry := x/s%2, y/s%2
		d += s * s * ((3 * rx) ^ ry)
		if ry == 0 {
			if rx == 1 {
				x, y = n-1-x, n-1-y
			}
			x, y = y, x
		}
	}
	return uint64(d) //nolint:gosec // none is negative
}
