package geo

import (
	"math"

	"github.com/natrontech/wattroom/server/internal/road"
)

const equatorM = 40_075_016.686

func cosDeg(d float64) float64 { return math.Cos(d * math.Pi / 180) }

// pt is a point of a place's own frame: metres east and south of its middle,
// as the world draws it (x east, z south).
type pt struct{ x, z float64 }

func (a pt) to(b pt) float64 { return math.Hypot(b.x-a.x, b.z-a.z) }

func (a pt) lerp(b pt, t float64) pt { return pt{a.x + (b.x-a.x)*t, a.z + (b.z-a.z)*t} }

// rect is a square of ground, its sides along the frame's.
type rect struct{ lo, hi pt }

// off is how far one rect lies from another: 0 where they touch.
func (a rect) off(b rect) float64 {
	return math.Hypot(max(0, b.lo.x-a.hi.x, a.lo.x-b.hi.x), max(0, b.lo.z-a.hi.z, a.lo.z-b.hi.z))
}

// frame lays everything about a place, its road, its houses and its ground,
// out on one flat sheet round the route's middle. The sheet stretches a
// little to the north and south, by half a percent 30 km out: the same for
// the road and for what stands beside it, so nothing moves against the road.
type frame struct{ lat0, lon0, kx, kz float64 }

func frameOf(line []road.LatLon) frame {
	south, north, west, east := 90.0, -90.0, 180.0, -180.0
	for _, p := range line {
		south, north = min(south, p.Lat), max(north, p.Lat)
		west, east = min(west, p.Lon), max(east, p.Lon)
	}
	f := frame{lat0: (south + north) / 2, lon0: (west + east) / 2, kz: equatorM / 360}
	f.kx = f.kz * cosDeg(f.lat0)
	return f
}

func (f frame) local(lat, lon float64) pt {
	return pt{(lon - f.lon0) * f.kx, (f.lat0 - lat) * f.kz}
}

func (f frame) global(p pt) (lat, lon float64) {
	return f.lat0 - p.z/f.kz, f.lon0 + p.x/f.kx
}

// mercator is a point on the web map's square, 0 to 1 from its north-west.
func mercator(lat, lon float64) (x, y float64) {
	s := math.Sin(lat * math.Pi / 180)
	return lon/360 + 0.5, 0.5 - math.Log((1+s)/(1-s))/(4*math.Pi)
}

func unmercator(x, y float64) (lat, lon float64) {
	return math.Atan(math.Sinh(math.Pi*(1-2*y))) * 180 / math.Pi, (x - 0.5) * 360
}

// tileAt is a tile's own number, and placeIn how its units lie in a frame.
type tileAt struct{ z, x, y int }

func (t tileAt) placeIn(f frame, extent float64) func([2]int32) pt {
	n := float64(int(1) << t.z)
	return func(p [2]int32) pt {
		lat, lon := unmercator((float64(t.x)+float64(p[0])/extent)/n, (float64(t.y)+float64(p[1])/extent)/n)
		return f.local(lat, lon)
	}
}

// tileOf is the tile at zoom z a point of the frame lies in.
func (f frame) tileOf(p pt, z int) tileAt {
	x, y := mercator(f.global(p))
	n := float64(int(1) << z)
	return tileAt{z, int(math.Floor(x * n)), int(math.Floor(y * n))}
}

// rect is the ground a tile covers.
func (f frame) rect(t tileAt) rect {
	in := t.placeIn(f, 1)
	return rect{in([2]int32{0, 0}), in([2]int32{1, 1})}
}

// tilesWithin lists the tiles at zoom z that come within r metres of a line,
// each once, in the order the line meets them.
func (f frame) tilesWithin(line []pt, r float64, z int) []tileAt {
	seen := map[tileAt]bool{}
	var out []tileAt
	side := equatorM * cosDeg(f.lat0) / float64(int(1)<<z)
	last := pt{math.Inf(1), 0}
	for i, p := range line {
		// A step of half a tile or the reach misses nothing.
		if i < len(line)-1 && p.to(last) < min(side/2, max(r/4, 50)) {
			continue
		}
		last = p
		a := f.tileOf(pt{p.x - r, p.z - r}, z)
		b := f.tileOf(pt{p.x + r, p.z + r}, z)
		for y := a.y; y <= b.y; y++ {
			for x := a.x; x <= b.x; x++ {
				if t := (tileAt{z, x, y}); !seen[t] {
					seen[t] = true
					out = append(out, t)
				}
			}
		}
	}
	return out
}
