package geo

import (
	"reflect"
	"testing"
)

// A street that touches the tile's edge with a point of its own and leaves
// keeps what lies inside; one that only touches it has nothing there.
func TestALineIsCutAtTheTilesEdge(t *testing.T) {
	for name, c := range map[string]struct{ line, want [][2]int32 }{
		"inside":             {[][2]int32{{1, 1}, {5, 5}}, [][2]int32{{1, 1}, {5, 5}}},
		"across the edge":    {[][2]int32{{5, 5}, {15, 5}}, [][2]int32{{5, 5}, {10, 5}}},
		"a point on it":      {[][2]int32{{2, 5}, {10, 5}, {15, 5}}, [][2]int32{{2, 5}, {10, 5}}},
		"coming in at one":   {[][2]int32{{15, 5}, {10, 5}, {2, 5}}, [][2]int32{{10, 5}, {2, 5}}},
		"touching it":        {[][2]int32{{15, 2}, {10, 5}, {15, 8}}, nil},
		"right through":      {[][2]int32{{-5, 5}, {15, 5}}, [][2]int32{{0, 5}, {10, 5}}},
		"nowhere near":       {[][2]int32{{20, 20}, {30, 20}}, nil},
		"out by a far point": {[][2]int32{{2, 5}, {10, 5}, {15, 5}, {20, 5}}, [][2]int32{{2, 5}, {10, 5}}},
	} {
		var want [][][2]int32
		if c.want != nil {
			want = [][][2]int32{c.want}
		}
		if got := clipLines([][][2]int32{c.line}, 10); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: %v, want %v", name, got, want)
		}
	}
}

// A tile that trips a bug costs its rider the scenery, never the server.
func TestAPanicWhileBuildingIsAnError(t *testing.T) {
	err := each(t.Context(), 8, func(i int) error { return []error{}[i] })
	if err == nil {
		t.Fatal("it was lost")
	}
}
