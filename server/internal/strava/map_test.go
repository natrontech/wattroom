package strava

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/muktihari/fit/decoder"
	"github.com/muktihari/fit/profile/basetype"
	"github.com/muktihari/fit/profile/filedef"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/testx"
)

// A ride's map reaches Strava unless the rider turned it off, only on a
// route of their own that is not from Strava, and never its hidden ends. The
// line is invented, across open ocean.
func TestTheMapGoesUnlessTheRiderTurnsItOff(t *testing.T) {
	st, userID, rideID := seedRide(t, "strava-map")
	other, err := st.Queries.CreateUser(t.Context(), db.CreateUserParams{DisplayName: "strava-map-coach", FtpWatts: 250, WeightKg: 70})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = st.Pool.Exec(context.Background(), "delete from users where id = $1", other.ID) })

	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := st.Pool.Exec(t.Context(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	place, err := testKeys.Seal(testx.Polyline6([][2]float64{{-48.90, -123.39}, {-48.85, -123.39}}))
	if err != nil {
		t.Fatal(err)
	}
	version := testKeys.Version()
	routeOf := func(owner pgtype.UUID, src string) pgtype.UUID {
		t.Helper()
		row, err := st.Queries.CreateRoute(t.Context(), db.CreateRouteParams{
			OwnerID: owner, Src: src, Name: "Mine", GenName: "Road · 5.6 km · 0 m",
			Road: []byte{1}, RoadHash: "h", LengthM: 5560, Climbs: []byte("[]"), EleSource: "file",
			GeomSealed: place, KeyVersion: &version,
		})
		if err != nil {
			t.Fatal(err)
		}
		return row.ID
	}

	// From 500 m, inside the hidden end, past 1,000 m.
	samples := make([]protocol.RiderMetrics, 120)
	for i := range samples {
		samples[i] = protocol.RiderMetrics{Watts: 250, M: 500 + 10*float64(i)}
	}
	var blob bytes.Buffer
	zw := gzip.NewWriter(&blob)
	if err := json.NewEncoder(zw).Encode(samples); err != nil {
		t.Fatal(err)
	}
	_ = zw.Close()
	exec("update rides set samples = $2, on_road = true, distance_m = 1190 where id = $1", rideID, blob.Bytes())

	srv, _, _ := fakeStrava(t)
	svc := newService(st, srv)
	placed := func() (first, count int) {
		t.Helper()
		ride, err := st.Queries.GetRideForUpload(t.Context(), rideID)
		if err != nil {
			t.Fatal(err)
		}
		data, err := svc.encode(t.Context(), ride)
		if err != nil {
			t.Fatal(err)
		}
		fit, err := decoder.New(bytes.NewReader(data)).Decode()
		if err != nil {
			t.Fatal(err)
		}
		first = -1
		for i, r := range filedef.NewActivity(fit.Messages...).Records {
			if r.PositionLat != basetype.Sint32Invalid {
				if first < 0 {
					first = i
				}
				count++
			}
		}
		return first, count
	}

	mine := routeOf(userID, "gpx")
	exec("update rides set route_id = $2 where id = $1", rideID, mine)
	if first, n := placed(); first < 50 || first > 51 || n < 69 {
		t.Errorf("first placed record %d of %d, want the 1,000 m one and all after it", first, n)
	}
	exec("update users set strava_map = false where id = $1", userID)
	if _, n := placed(); n != 0 {
		t.Errorf("%d records placed after the rider turned it off", n)
	}
	exec("update users set strava_map = true where id = $1", userID)
	for what, id := range map[string]pgtype.UUID{
		"from Strava": routeOf(userID, "stravagpx"), "another rider's": routeOf(other.ID, "gpx"),
	} {
		exec("update rides set route_id = $2 where id = $1", rideID, id)
		if _, n := placed(); n != 0 {
			t.Errorf("a route %s: %d records placed", what, n)
		}
	}
}

// A ride on no road goes with its speed; one marked as on a road that the save
// could not place goes with none, rather than a flat one it never rode.
func TestOnlyARideOnNoRoadGetsAFlatSpeed(t *testing.T) {
	st, _, rideID := seedRide(t, "strava-flat")
	srv, _, _ := fakeStrava(t)
	svc := newService(st, srv)
	ride, err := st.Queries.GetRideForUpload(t.Context(), rideID)
	if err != nil {
		t.Fatal(err)
	}
	if ride.WeightKg != 70 {
		t.Fatalf("weight %d, want the account's 70", ride.WeightKg)
	}
	hasDistance := func() bool {
		t.Helper()
		data, err := svc.encode(t.Context(), ride)
		if err != nil {
			t.Fatal(err)
		}
		fit, err := decoder.New(bytes.NewReader(data)).Decode()
		if err != nil {
			t.Fatal(err)
		}
		return filedef.NewActivity(fit.Messages...).Sessions[0].TotalDistance != basetype.Uint32Invalid
	}
	if !hasDistance() {
		t.Error("a ride on no road went without its distance")
	}
	yes := true
	ride.OnRoad = &yes
	if hasDistance() {
		t.Error("a road ride the save never placed got a flat distance")
	}
}
