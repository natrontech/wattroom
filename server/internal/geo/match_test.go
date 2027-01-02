package geo

import "testing"

// A street cut in three, one piece drawn backwards, is one street; the lane
// that turns off it at a cut stays its own.
func TestAStreetsPiecesAreStrungTogether(t *testing.T) {
	got := strung([][]pt{
		{{0, 0}, {50, 0}},
		{{50, 0}, {50, 40}},
		{{100, 5}, {50, 0}},
		{{100, 5}, {150, 10}},
	})
	if len(got) != 2 || len(got[0]) != 4 || len(got[1]) != 2 {
		t.Fatalf("strung into %v, want a street of four points and a lane of two", got)
	}
}
