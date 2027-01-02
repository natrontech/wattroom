package geo

import (
	"bytes"
	"testing"
)

// A building the map has twice is drawn once; its neighbour stays.
func TestAHouseInsideAnotherIsDropped(t *testing.T) {
	big := house{at: pt{0, 0}, long: 20, wide: 10, turn: 0.4}
	part := house{at: pt{1, 1}, long: 12, wide: 8, turn: 0.4}
	next := house{at: pt{0, 14}, long: 20, wide: 10, turn: 0.4}
	if got := apart([]house{part, big, next}); len(got) != 2 || got[0] != big || got[1] != next {
		t.Fatalf("kept %v, want the whole and its neighbour", got)
	}
}

// A row of houses shares its x but for a float's last digits, and those differ by processor.
func TestHousesInARowAreSentInOneOrder(t *testing.T) {
	north, south := house{at: pt{30, 100}, high: 5}, house{at: pt{30, 130}, high: 6}
	want := packHouses(nil, []house{north, south})
	south.at.x -= 1e-9
	if got := packHouses(nil, []house{south, north}); !bytes.Equal(got, want) {
		t.Errorf("sent as %v, want %v", got, want)
	}
}
