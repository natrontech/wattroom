// Package geo reads WattRoom's own copy of the map (WATTROOM.md, "Roads and
// the world"): what stands along a route, its houses, woods, water, side
// streets and ground, cut to what its rider may see. The copy is two files the
// operator puts beside the server (deploy/README.md "The map"); nothing here
// asks anyone else for a tile, so no map company ever learns where a route runs.
package geo

import (
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math/bits"
	"os"
	"sort"
	"sync"
)

// The PMTiles v3 container (github.com/protomaps/PMTiles, spec/v3): a fixed
// header, directories of Hilbert tile ids, then the tiles.
const (
	headerLen = 127
	// A directory or a tile past this is a broken file, not a big one.
	maxBlob = 32 << 20
	// The leaf directories one archive keeps read: a route's tiles lie in a few.
	maxLeaves = 64

	compressNone = 1
	compressGzip = 2
)

// errNoTile is a tile the archive does not hold: open sea, or past its edge.
var errNoTile = errors.New("geo: no such tile")

type entry struct {
	id     uint64
	offset uint64
	length uint32
	run    uint32
}

// Archive is one PMTiles file, open for the life of the server.
type Archive struct {
	file io.ReaderAt
	// Close is the file's.
	io.Closer

	leafOffset, dataOffset uint64
	inner, tiles           byte
	MaxZoom                int
	// West, South, East and North are the extract's own box, in degrees.
	West, South, East, North float64

	root []entry

	mu     sync.Mutex
	leaves map[uint64][]entry
}

// Open reads an archive's header and root directory.
func Open(path string) (*Archive, error) {
	f, err := os.Open(path) //nolint:gosec // the operator's own file, from the environment
	if err != nil {
		return nil, err
	}
	a, err := newArchive(f)
	if err != nil {
		_ = f.Close()
		return nil, fmt.Errorf("geo: %s: %w", path, err)
	}
	a.Closer = f
	return a, nil
}

func newArchive(r io.ReaderAt) (*Archive, error) {
	h := make([]byte, headerLen)
	if _, err := r.ReadAt(h, 0); err != nil {
		return nil, fmt.Errorf("header: %w", err)
	}
	if string(h[:7]) != "PMTiles" || h[7] != 3 {
		return nil, errors.New("not a PMTiles v3 file")
	}
	u64 := func(at int) uint64 { return binary.LittleEndian.Uint64(h[at:]) }
	deg := func(at int) float64 {
		return float64(int32(binary.LittleEndian.Uint32(h[at:]))) / 1e7 //nolint:gosec // the format's own signed field
	}
	a := &Archive{
		file: r, leafOffset: u64(40), dataOffset: u64(56),
		inner: h[97], tiles: h[98], MaxZoom: int(h[101]),
		West: deg(102), South: deg(106), East: deg(110), North: deg(114),
		leaves: map[uint64][]entry{},
	}
	root, err := a.directory(u64(8), u64(16))
	if err != nil {
		return nil, fmt.Errorf("root directory: %w", err)
	}
	a.root = root
	return a, nil
}

func (a *Archive) read(offset, length uint64) ([]byte, error) {
	if length > maxBlob {
		return nil, fmt.Errorf("a blob of %d bytes", length)
	}
	b := make([]byte, length)
	_, err := a.file.ReadAt(b, int64(offset)) //nolint:gosec // past the file's end is an error either way
	return b, err
}

func unpack(b []byte, how byte) ([]byte, error) {
	switch how {
	case compressNone:
		return b, nil
	case compressGzip:
		z, err := gzip.NewReader(bytes.NewReader(b))
		if err != nil {
			return nil, err
		}
		out, err := io.ReadAll(io.LimitReader(z, maxBlob+1))
		if err == nil && len(out) > maxBlob {
			err = errors.New("unpacks too big")
		}
		return out, err
	}
	return nil, fmt.Errorf("compression %d is not read here", how)
}

func (a *Archive) directory(offset, length uint64) ([]entry, error) {
	b, err := a.read(offset, length)
	if err != nil {
		return nil, err
	}
	if b, err = unpack(b, a.inner); err != nil {
		return nil, err
	}
	p := wire{b: b}
	n := p.varint()
	// Four varints an entry, a byte each at the least.
	if p.bad || n > uint64(len(b)) {
		return nil, errors.New("directory length")
	}
	out := make([]entry, n)
	var id uint64
	for i := range out {
		id += p.varint()
		out[i].id = id
	}
	for i := range out {
		out[i].run = uint32(p.varint()) //nolint:gosec // a count of tiles
	}
	for i := range out {
		out[i].length = uint32(p.varint()) //nolint:gosec // read() bounds it
	}
	for i := range out {
		v := p.varint()
		if v == 0 && i > 0 {
			out[i].offset = out[i-1].offset + uint64(out[i-1].length)
		} else {
			out[i].offset = v - 1
		}
	}
	if p.bad {
		return nil, errors.New("directory cut short")
	}
	return out, nil
}

// find is the entry that holds tile id, or the leaf it is listed in.
func find(dir []entry, id uint64) (entry, bool) {
	i := sort.Search(len(dir), func(k int) bool { return dir[k].id > id }) - 1
	if i < 0 {
		return entry{}, false
	}
	e := dir[i]
	return e, e.run == 0 || id < e.id+uint64(e.run)
}

func (a *Archive) leaf(e entry) ([]entry, error) {
	a.mu.Lock()
	dir, ok := a.leaves[e.offset]
	a.mu.Unlock()
	if ok {
		return dir, nil
	}
	dir, err := a.directory(a.leafOffset+e.offset, uint64(e.length))
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.leaves) >= maxLeaves {
		clear(a.leaves)
	}
	a.leaves[e.offset] = dir
	return dir, nil
}

// Tile is one tile's bytes, unpacked; errNoTile where the archive has none.
func (a *Archive) Tile(z, x, y int) ([]byte, error) {
	if z < 0 || z > a.MaxZoom || x < 0 || y < 0 || x >= 1<<z || y >= 1<<z {
		return nil, errNoTile
	}
	id := tileID(z, x, y)
	dir := a.root
	// The format nests a leaf or two deep.
	for range 4 {
		e, ok := find(dir, id)
		if !ok {
			return nil, errNoTile
		}
		if e.run > 0 {
			b, err := a.read(a.dataOffset+e.offset, uint64(e.length))
			if err != nil {
				// Never which tile: the error is logged, and a tile says where a rider's route runs.
				return nil, fmt.Errorf("geo: tile: %w", err)
			}
			return unpack(b, a.tiles)
		}
		var err error
		if dir, err = a.leaf(e); err != nil {
			return nil, fmt.Errorf("geo: leaf directory: %w", err)
		}
	}
	return nil, errors.New("geo: directories nest too deep")
}

// tileID is a tile's place on the Hilbert curve through every zoom before its own.
func tileID(z, x, y int) uint64 {
	id := (uint64(1)<<(2*z) - 1) / 3
	for s := 1 << z >> 1; s > 0; s >>= 1 {
		rx, ry := 0, 0
		if x&s > 0 {
			rx = 1
		}
		if y&s > 0 {
			ry = 1
		}
		id += uint64(s) * uint64(s) * uint64((3*rx)^ry) //nolint:gosec // none is negative
		if ry == 0 {
			if rx == 1 {
				x, y = s-1-x&(s-1), s-1-y&(s-1)
			}
			x, y = y, x
		}
	}
	return id
}

// zoomFor is the coarsest zoom whose pixels, `px` to a tile, are at most m
// metres at lat: never past what the archive holds.
func (a *Archive) zoomFor(lat, m float64, px int) int {
	n := equatorM * cosDeg(lat) / (m * float64(px))
	z := bits.Len(uint(max(1, n))) // rounds up to the next power of two
	return min(z, a.MaxZoom)
}
