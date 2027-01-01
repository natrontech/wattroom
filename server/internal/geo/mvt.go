package geo

import (
	"encoding/binary"
	"errors"
	"math"
)

// wire reads protobuf's few wire types. A read past the end sets bad and
// gives zeros, so a caller checks once.
type wire struct {
	b   []byte
	bad bool
}

func (p *wire) varint() uint64 {
	v, n := binary.Uvarint(p.b)
	if n <= 0 {
		p.bad, p.b = true, nil
		return 0
	}
	p.b = p.b[n:]
	return v
}

func (p *wire) take(n uint64) []byte {
	if n > uint64(len(p.b)) {
		p.bad, p.b = true, nil
		return nil
	}
	out := p.b[:n]
	p.b = p.b[n:]
	return out
}

// field is the next field's number, and its bytes where it has some or its
// number where it has none; ok is false at the end.
func (p *wire) field() (num uint64, data []byte, v uint64, ok bool) {
	if len(p.b) == 0 || p.bad {
		return 0, nil, 0, false
	}
	key := p.varint()
	switch key & 7 {
	case 0:
		v = p.varint()
	case 1:
		if data = p.take(8); data != nil {
			v = binary.LittleEndian.Uint64(data)
		}
	case 2:
		data = p.take(p.varint())
	case 5:
		if data = p.take(4); data != nil {
			v = uint64(binary.LittleEndian.Uint32(data))
		}
	default:
		p.bad = true
	}
	return key >> 3, data, v, !p.bad
}

const (
	geomPoint = 1
	geomLine  = 2
	geomArea  = 3
)

// feature is one thing on a vector tile, its rings or lines in the tile's own
// units, 0 to extent across it.
type feature struct {
	id   uint64
	kind uint64
	// parts are its lines, or its rings: an outer ring, then the holes in it.
	parts [][][2]int32
	tags  map[string]any
}

func (f *feature) str(key string) string {
	s, _ := f.tags[key].(string)
	return s
}

func (f *feature) num(key string) float64 {
	n, _ := f.tags[key].(float64)
	return n
}

func (f *feature) is(key string) bool {
	b, _ := f.tags[key].(bool)
	return b
}

type layer struct {
	extent   float64
	features []feature
}

var errTile = errors.New("geo: a tile that could not be read")

// decode reads the layers a caller wants of a Mapbox vector tile, skipping
// the others unread: a tile's roads cost nothing to somebody after its lakes.
func decode(b []byte, want ...string) (map[string]layer, error) {
	out := map[string]layer{}
	p := wire{b: b}
	for {
		num, data, _, ok := p.field()
		if !ok {
			break
		}
		if num != 3 {
			continue
		}
		name, l, err := decodeLayer(data, want)
		if err != nil {
			return nil, err
		}
		if name != "" {
			out[name] = l
		}
	}
	if p.bad {
		return nil, errTile
	}
	return out, nil
}

func decodeLayer(b []byte, want []string) (string, layer, error) {
	var name string
	var keys []string
	var values []any
	var raw [][]byte
	l := layer{extent: 4096}
	for p := (wire{b: b}); ; {
		num, data, v, ok := p.field()
		if !ok {
			if p.bad {
				return "", l, errTile
			}
			break
		}
		switch num {
		case 1:
			name = string(data)
			if !contains(want, name) {
				return "", l, nil
			}
		case 2:
			raw = append(raw, data)
		case 3:
			keys = append(keys, string(data))
		case 4:
			values = append(values, decodeValue(data))
		case 5:
			if v > 0 {
				l.extent = float64(v)
			}
		}
	}
	if !contains(want, name) {
		return "", l, nil
	}
	l.features = make([]feature, 0, len(raw))
	for _, r := range raw {
		f, err := decodeFeature(r, keys, values)
		if err != nil {
			return "", l, err
		}
		l.features = append(l.features, f)
	}
	return name, l, nil
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

// decodeValue is a tag's value: a string, a bool, or any number as a float64.
func decodeValue(b []byte) any {
	p := wire{b: b}
	num, data, v, ok := p.field()
	if !ok {
		return nil
	}
	switch num {
	case 1:
		return string(data)
	case 2:
		return float64(math.Float32frombits(uint32(v))) //nolint:gosec // four bytes were read
	case 3:
		return math.Float64frombits(v)
	case 4, 5:
		return float64(int64(v)) //nolint:gosec // two's complement, as the format has it
	case 6:
		return float64(unzig(v))
	case 7:
		return v != 0
	}
	return nil
}

func unzig(v uint64) int64 { return int64(v>>1) ^ -int64(v&1) } //nolint:gosec // zigzag

func decodeFeature(b []byte, keys []string, values []any) (feature, error) {
	f := feature{tags: map[string]any{}}
	var geometry []byte
	p := wire{b: b}
	for {
		num, data, v, ok := p.field()
		if !ok {
			break
		}
		switch num {
		case 1:
			f.id = v
		case 2:
			for t := (wire{b: data}); len(t.b) > 0; {
				k, v := t.varint(), t.varint()
				if t.bad || k >= uint64(len(keys)) || v >= uint64(len(values)) {
					return f, errTile
				}
				f.tags[keys[k]] = values[v]
			}
		case 3:
			f.kind = v
		case 4:
			geometry = data
		}
	}
	if p.bad {
		return f, errTile
	}
	var x, y int64
	var part [][2]int32
	done := func() {
		if len(part) > 0 {
			f.parts = append(f.parts, part)
		}
		part = nil
	}
	for g := (wire{b: geometry}); len(g.b) > 0; {
		c := g.varint()
		n := c >> 3
		// Two bytes a point at the least.
		if c&7 != 7 && n > uint64(len(g.b)) {
			return f, errTile
		}
		switch c & 7 {
		case 1, 2:
			for range n {
				if c&7 == 1 {
					done()
				}
				x += unzig(g.varint())
				y += unzig(g.varint())
				part = append(part, [2]int32{clamp32(x), clamp32(y)})
			}
		case 7: // a ring closes on its own start
		default:
			return f, errTile
		}
		if g.bad {
			return f, errTile
		}
	}
	done()
	return f, nil
}

func clamp32(v int64) int32 {
	return int32(min(max(v, math.MinInt32), math.MaxInt32)) //nolint:gosec // just bounded
}
