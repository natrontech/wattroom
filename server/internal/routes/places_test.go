package routes

import (
	"math"
	"testing"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/road"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/testx"
)

// A ride's map is its owner's route between the hidden ends, every lap, and
// nothing at all for a route from Strava. The line is invented, across open
// ocean.
func TestPlacesKeepTheHiddenEnds(t *testing.T) {
	keys := testKey(t, "k")
	start, finish := road.LatLon{Lat: -48.90, Lon: -123.39}, road.LatLon{Lat: -48.85, Lon: -123.39}
	line := testx.Polyline6([][2]float64{{start.Lat, start.Lon}, {-48.88, -123.39}, {finish.Lat, finish.Lon}})
	sealed, version, err := placeOf(keys, line)
	if err != nil {
		t.Fatal(err)
	}
	lengthM := metresBetween(start, finish)
	row := db.GetOwnerRoutePlaceRow{Src: "gpx", GeomSealed: sealed, KeyVersion: version, LengthM: int32(math.Round(lengthM))}

	// Up the road, then back down it.
	var metrics []protocol.RiderMetrics
	for m := 0.0; m < lengthM; m += 10 {
		metrics = append(metrics, protocol.RiderMetrics{M: m})
	}
	for m := lengthM; m > 0; m -= 10 {
		metrics = append(metrics, protocol.RiderMetrics{M: m})
	}
	places, err := Places(keys, row, metrics)
	if err != nil {
		t.Fatal(err)
	}
	shown := 0
	for i, p := range places {
		m := metrics[i].M
		hidden := m < testx.PrivateEndM-1 || m > lengthM-testx.PrivateEndM+1
		if p == nil {
			if !hidden && m > testx.PrivateEndM+1 && m < lengthM-testx.PrivateEndM-1 {
				t.Fatalf("no place at %.0f m", m)
			}
			continue
		}
		if hidden {
			t.Fatalf("a place at %.0f m, inside a hidden end", m)
		}
		if off := math.Abs(metresBetween(start, *p) - m); off > 2 {
			t.Fatalf("the place at %.0f m is %.1f m off", m, off)
		}
		shown++
	}
	if shown == 0 {
		t.Fatal("no second was placed")
	}

	row.Src = stravaSrc
	if places, err := Places(keys, row, metrics); err != nil || places != nil {
		t.Errorf("a route from Strava: %d places, %v", len(places), err)
	}
	row.Src, row.LengthM = "gpx", 1500
	places, err = Places(keys, row, []protocol.RiderMetrics{{M: 750}})
	if err != nil || places[0] != nil {
		t.Errorf("a road that is all hidden ends: %v, %v", places, err)
	}
}
