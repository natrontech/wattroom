package geo

import "testing"

// A building the map has twice is drawn once; its neighbour stays.
func TestAHouseInsideAnotherIsDropped(t *testing.T) {
	big := house{at: pt{0, 0}, long: 20, wide: 10, turn: 0.4}
	part := house{at: pt{1, 1}, long: 12, wide: 8, turn: 0.4}
	next := house{at: pt{0, 14}, long: 20, wide: 10, turn: 0.4}
	if got := apart([]house{part, big, next}); len(got) != 2 || got[0] != big || got[1] != next {
		t.Fatalf("kept %v, want the whole and its neighbour", got)
	}
}
