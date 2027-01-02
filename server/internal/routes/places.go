package routes

import (
	"errors"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/road"
	"github.com/natrontech/wattroom/server/internal/secrets"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// Places is where in the world each second of a ride on its owner's route was,
// from the metres its samples keep along the stored road. A Strava activity is
// often public, so it is the crew's cut: nil within RouteHiddenEndM of either
// end, on every lap. Nil throughout for a route from Strava, which stays with
// its owner, and for one stored without its place.
func Places(keys *secrets.Cipher, row db.GetOwnerRoutePlaceRow, metrics []protocol.RiderMetrics) ([]*road.LatLon, error) {
	if row.Src == stravaSrc || row.GeomSealed == nil {
		return nil, nil
	}
	shape, err := Open(keys, row.GeomSealed, row.KeyVersion)
	if err != nil {
		return nil, err
	}
	points, err := road.DecodePolyline6(shape, -1)
	if err != nil {
		return nil, err
	}
	if len(points) < 2 {
		return nil, errors.New("routes: a shape of fewer than two points")
	}
	lengthM, end := float64(row.LengthM), float64(protocol.RouteHiddenEndM)
	along, from, to := cut(points, end, lengthM-end, lengthM)
	out := make([]*road.LatLon, len(metrics))
	for i, s := range metrics {
		if m := s.M / lengthM * along[len(along)-1]; m >= from && m <= to {
			p := at(points, along, m)
			out[i] = &p
		}
	}
	return out, nil
}
