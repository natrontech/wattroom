package routes

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/geo"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/road"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// What stands along a route (docs/spec/world.md "Real scenery"): its houses,
// streets, woods, water and ground, read from the operator's own copy of the
// map. To its owner and nobody else: houses and streets say where a road runs,
// and a crew is promised its heights and turns only. And never what stands
// round its ends, the owner included: a ride's picture is shown to others.

const (
	// A place is half a megabyte packed; this many are kept for a ride opened
	// again or carried on, and none for longer than a day.
	placesKept   = 12
	placeKeptFor = 24 * time.Hour
	// Long enough for the longest route a rider may keep.
	placeWithin = 30 * time.Second
	// placesPerWindow is how many an account may ask for in a saveWindow.
	placesPerWindow = 30
)

const noPlaceHint = "This server has no map of where this route runs. It rides through an invented country."

// builtPlace is a place as it is sent, packed: along the whole road, and along
// the crew's cut of it, which its owner rides too on a crew's ride.
type builtPlace struct{ whole, cut []byte }

type placeCache struct {
	// building holds one build at a time: the sessions being ridden come first.
	building chan struct{}
	mu       sync.Mutex
	kept     map[string]builtPlace
	// order is the routes, longest unasked first.
	order []string
}

func newPlaceCache() *placeCache {
	return &placeCache{building: make(chan struct{}, 1), kept: map[string]builtPlace{}}
}

func (c *placeCache) get(route string) (builtPlace, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	b, ok := c.kept[route]
	if ok {
		c.order = append(slices.DeleteFunc(c.order, func(o string) bool { return o == route }), route)
	}
	return b, ok
}

func (c *placeCache) put(route string, b builtPlace) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.kept[route] = b
	c.order = append(c.order, route)
	for len(c.order) > placesKept {
		delete(c.kept, c.order[0])
		c.order = c.order[1:]
	}
	time.AfterFunc(placeKeptFor, func() { c.drop(route) })
}

// drop forgets a route's place.
func (c *placeCache) drop(route string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.kept, route)
	c.order = slices.DeleteFunc(c.order, func(o string) bool { return o == route })
}

// SetMap hands the service the operator's copy of the map. Without it every
// route rides through an invented country.
func (s *Service) SetMap(m *geo.Source) { s.land = m }

// handlePlace serves what stands along a route to its owner; anyone else's
// route reads as absent.
func (s *Service) handlePlace(w http.ResponseWriter, r *http.Request) {
	user, id, ok := s.owned(w, r)
	if !ok {
		return
	}
	row, err := s.store.Queries.GetOwnerRoutePlace(r.Context(), db.GetOwnerRoutePlaceParams{ID: id, OwnerID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w)
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "get route place failed", err, "That route's map could not be loaded.")
		return
	}
	if row.GeomSealed == nil || s.land == nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", noPlaceHint)
		return
	}
	built, kept := s.places.get(store.UUIDString(id))
	if !kept {
		if !s.placeAsks.Spend(user.ID) {
			httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "That is a lot of routes at once. Try again in a minute.")
			return
		}
		built, err = s.buildPlace(r.Context(), id, row)
	}
	switch {
	case errors.Is(err, geo.ErrNoMap), errors.Is(err, geo.ErrOutside), errors.Is(err, geo.ErrHidden):
		httpx.WriteError(w, http.StatusNotFound, "not_found", noPlaceHint)
		return
	case r.Context().Err() != nil:
		return
	case err != nil:
		httpx.Fail(w, s.log, "route place not built", err, "This route's surroundings could not be read. Its road still rides.")
		return
	}
	packed := built.whole
	if r.URL.Query().Get("cut") != "" {
		packed = built.cut
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	// Never in the browser's cache, which does not know one account from the next.
	w.Header().Set("Cache-Control", "private, no-store")
	if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		w.Header().Set("Content-Encoding", "gzip")
		_, _ = w.Write(packed)
		return
	}
	in, err := gzip.NewReader(bytes.NewReader(packed))
	if err != nil {
		httpx.Fail(w, s.log, "route place not read back", err, "This route's surroundings could not be read. Its road still rides.")
		return
	}
	_, _ = io.Copy(w, in) //nolint:gosec // our own bytes, packed above
}

// buildPlace builds a place and keeps it. It is finished for the next to ask
// even where the rider who asked has stopped waiting.
func (s *Service) buildPlace(asked context.Context, id pgtype.UUID, row db.GetOwnerRoutePlaceRow) (built builtPlace, err error) {
	select {
	case s.places.building <- struct{}{}:
		defer func() { <-s.places.building }()
	case <-asked.Done():
		return built, asked.Err()
	}
	route := store.UUIDString(id)
	if built, ok := s.places.get(route); ok {
		return built, nil
	}
	m, err := s.land.Map()
	if err != nil {
		return built, err
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(asked), placeWithin)
	defer cancel()
	stored, err := s.store.Queries.GetRouteRoad(ctx, id)
	if err != nil {
		return built, err
	}
	whole, err := WholeRoad(s.keys, stored.Road, stored.RoadSealed, stored.KeyVersion)
	if err != nil {
		return built, err
	}
	ridden, err := road.UnpackRoad(whole)
	if err != nil {
		return built, err
	}
	shape, err := Open(s.keys, row.GeomSealed, row.KeyVersion)
	if err != nil {
		return built, err
	}
	points, err := road.DecodePolyline6(shape, -1)
	if err != nil {
		return built, err
	}
	const end = protocol.RouteHiddenEndM
	// The crew's road, as handleRoad cuts it: the line it is sent is as long.
	cut, originM := ridden.Cut(end, ridden.LengthM-end)
	place, err := m.Place(ctx, geo.Route{Shape: points, LengthM: ridden.LengthM, Heights: ridden.Heights, HiddenM: end})
	if err != nil {
		return built, err
	}
	if built.whole, err = packPlace(place, 0, ridden.LengthM); err != nil {
		return built, err
	}
	if built.cut, err = packPlace(place, originM, originM+cut.LengthM); err != nil {
		return built, err
	}
	s.places.put(route, built)
	return built, nil
}

func packPlace(p *geo.Place, fromM, toM float64) ([]byte, error) {
	raw, err := p.Encode(fromM, toM)
	if err != nil {
		return nil, err
	}
	var b bytes.Buffer
	z := gzip.NewWriter(&b)
	if _, err := z.Write(raw); err != nil {
		return nil, err
	}
	err = z.Close()
	return b.Bytes(), err
}
