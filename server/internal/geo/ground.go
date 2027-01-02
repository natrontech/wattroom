package geo

import (
	"bytes"
	"errors"
	"image"
	_ "image/png" // one of the two forms a height tile comes in
	"math"
	"sync"

	_ "golang.org/x/image/webp" // and the other
)

// heights reads the terrain archive: Terrarium tiles, a height packed in each
// pixel's colour (github.com/tilezen/joerd, docs/formats.md).
type heights struct {
	a *Archive
	f frame
	z int

	mu    sync.Mutex
	tiles map[[2]int]*heightTile
}

type heightTile struct {
	once sync.Once
	px   int
	m    []float32 // nil where the archive has none
	err  error
}

func newHeights(a *Archive, f frame, metres float64) *heights {
	return &heights{a: a, f: f, z: a.zoomFor(f.lat0, metres, 512), tiles: map[[2]int]*heightTile{}}
}

func (h *heights) tile(x, y int) *heightTile {
	h.mu.Lock()
	t := h.tiles[[2]int{x, y}]
	if t == nil {
		t = &heightTile{}
		h.tiles[[2]int{x, y}] = t
	}
	h.mu.Unlock()
	t.once.Do(func() {
		b, err := h.a.Tile(h.z, x, y)
		if errors.Is(err, errNoTile) {
			return
		}
		if err != nil {
			t.err = err
			return
		}
		t.px, t.m, t.err = terrarium(b)
	})
	return t
}

func terrarium(b []byte) (int, []float32, error) {
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		return 0, nil, err
	}
	r := img.Bounds()
	n := r.Dx()
	if n < 2 || n > 1024 || r.Dy() != n {
		return 0, nil, errTile
	}
	out := make([]float32, n*n)
	at := func(c []uint8) float32 { return float32(c[0])*256 + float32(c[1]) + float32(c[2])/256 - 32768 }
	switch p := img.(type) {
	case *image.NRGBA:
		for y := range n {
			row := p.Pix[y*p.Stride:]
			for x := range n {
				out[y*n+x] = at(row[4*x:])
			}
		}
	case *image.RGBA:
		for y := range n {
			row := p.Pix[y*p.Stride:]
			for x := range n {
				out[y*n+x] = at(row[4*x:])
			}
		}
	default:
		for y := range n {
			for x := range n {
				c, g, b, _ := img.At(r.Min.X+x, r.Min.Y+y).RGBA()
				out[y*n+x] = at([]uint8{uint8(c >> 8), uint8(g >> 8), uint8(b >> 8)}) //nolint:gosec // a 16-bit channel's high byte
			}
		}
	}
	return n, out, nil
}

// at is the ground's height at a point, between its four nearest pixels; ok is
// false where the archive has none.
func (h *heights) at(p pt) (float64, bool, error) {
	mx, my := mercator(h.f.global(p))
	n := float64(int(1) << h.z)
	t := h.tile(int(math.Floor(mx*n)), int(math.Floor(my*n)))
	if t.err != nil || t.m == nil {
		return 0, false, t.err
	}
	// Half a pixel in from a tile's edge it reads the edge's own: a few metres' flat, never a neighbour's tile for it.
	px := (mx*n-math.Floor(mx*n))*float64(t.px) - 0.5
	py := (my*n-math.Floor(my*n))*float64(t.px) - 0.5
	px, py = min(max(px, 0), float64(t.px-1)), min(max(py, 0), float64(t.px-1))
	x, y := min(int(px), t.px-2), min(int(py), t.px-2)
	u, v := px-float64(x), py-float64(y)
	g := func(i, j int) float64 { return float64(t.m[(y+j)*t.px+x+i]) }
	return (g(0, 0)*(1-u)+g(1, 0)*u)*(1-v) + (g(0, 1)*(1-u)+g(1, 1)*u)*v, true, nil
}

// fit is how far the route's own heights stand off the survey's, over the
// whole place. A barometer drifts by tens of metres on a long ride and a
// file's heights may come from another model; the rider rides their own, so
// the ground is brought to the road and never the road to the ground.
type fit struct {
	x0, z0 float64
	nx, nz int
	d      []float64
}

const fitM = 100.0

// fitTo spreads each sample's difference out from the road: the mean of every
// cell's own samples, and where there is none, of the ever wider cells round
// it. Linear in the area, however long the road.
func fitTo(lo, hi pt, at []pt, diff []float64) fit {
	f := fit{x0: lo.x, z0: lo.z, nx: int((hi.x-lo.x)/fitM) + 2, nz: int((hi.z-lo.z)/fitM) + 2}
	type level struct {
		nx, nz int
		v, w   []float64
	}
	levels := []level{{f.nx, f.nz, make([]float64, f.nx*f.nz), make([]float64, f.nx*f.nz)}}
	for i, p := range at {
		// Shared out over the four nearest nodes, so the field does not step as the road crosses a cell.
		gx, gz := (p.x-f.x0)/fitM, (p.z-f.z0)/fitM
		x, z := int(math.Floor(gx)), int(math.Floor(gz))
		u, v := gx-float64(x), gz-float64(z)
		for _, c := range [4]struct {
			i, j int
			w    float64
		}{{x, z, (1 - u) * (1 - v)}, {x + 1, z, u * (1 - v)}, {x, z + 1, (1 - u) * v}, {x + 1, z + 1, u * v}} {
			if c.i < 0 || c.j < 0 || c.i >= f.nx || c.j >= f.nz {
				continue
			}
			levels[0].v[c.j*f.nx+c.i] += diff[i] * c.w
			levels[0].w[c.j*f.nx+c.i] += c.w
		}
	}
	for l := levels[0]; l.nx > 1 || l.nz > 1; l = levels[len(levels)-1] {
		up := level{nx: (l.nx + 1) / 2, nz: (l.nz + 1) / 2}
		up.v, up.w = make([]float64, up.nx*up.nz), make([]float64, up.nx*up.nz)
		for j := range l.nz {
			for i := range l.nx {
				// A cell counts for what it knows and no more than one cell's worth.
				w := min(1, l.w[j*l.nx+i])
				if w > 0 {
					up.v[j/2*up.nx+i/2] += l.v[j*l.nx+i] / l.w[j*l.nx+i] * w
					up.w[j/2*up.nx+i/2] += w
				}
			}
		}
		levels = append(levels, up)
	}
	top := levels[len(levels)-1]
	known := []float64{0}
	if top.w[0] > 0 {
		known[0] = top.v[0] / top.w[0]
	}
	above := top
	for k := len(levels) - 2; k >= 0; k-- {
		l := levels[k]
		next := make([]float64, l.nx*l.nz)
		for j := range l.nz {
			for i := range l.nx {
				wide := bilinear(known, above.nx, above.nz, (float64(i)-0.5)/2, (float64(j)-0.5)/2)
				w := min(1, l.w[j*l.nx+i])
				own := 0.0
				if w > 0 {
					own = l.v[j*l.nx+i] / l.w[j*l.nx+i]
				}
				next[j*l.nx+i] = own*w + wide*(1-w)
			}
		}
		known, above = next, l
	}
	f.d = known
	return f
}

func bilinear(v []float64, nx, nz int, x, z float64) float64 {
	x, z = min(max(x, 0), float64(nx-1)), min(max(z, 0), float64(nz-1))
	i, j := min(int(x), max(nx-2, 0)), min(int(z), max(nz-2, 0))
	u, w := x-float64(i), z-float64(j)
	i1, j1 := min(i+1, nx-1), min(j+1, nz-1)
	return (v[j*nx+i]*(1-u)+v[j*nx+i1]*u)*(1-w) + (v[j1*nx+i]*(1-u)+v[j1*nx+i1]*u)*w
}

func (f fit) at(p pt) float64 {
	return bilinear(f.d, f.nx, f.nz, (p.x-f.x0)/fitM, (p.z-f.z0)/fitM)
}
