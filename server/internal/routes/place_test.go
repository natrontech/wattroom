package routes

import (
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/natrontech/wattroom/server/internal/geo"
	"github.com/natrontech/wattroom/server/internal/geo/geotest"
	"github.com/natrontech/wattroom/server/internal/road"
)

// placed is roadSetup on a route through geotest's country, with its map.
func placed(t *testing.T) *crewOf {
	t.Helper()
	shape, lengthM, heights := geotest.Route()
	was := request
	t.Cleanup(func() { request = was })
	request = map[string]any{
		"src": "gpx", "eleSource": "file", "climbs": []any{}, "shape": encodePolyline6(shape),
		"road": road.Road{LengthM: lengthM, Heights: heights, Turns: make([]int8, len(heights)-1)}.Pack(),
	}
	c := roadSetup(t)
	dir := t.TempDir()
	if err := geotest.Write(dir); err != nil {
		t.Fatal(err)
	}
	c.h.svc.SetMap(geo.NewSource(dir))
	return c
}

func (c *crewOf) place(t *testing.T, who, encoding string, query ...string) (int, []byte, http.Header) {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/routes/"+c.route+"/place"+strings.Join(query, ""), nil)
	req.Header.Set("X-Test-User", who)
	req.Header.Set("Accept-Encoding", encoding)
	w := httptest.NewRecorder()
	c.h.mux.ServeHTTP(w, req)
	return w.Code, w.Body.Bytes(), w.Header()
}

// fromM is the metre a place's line starts at.
func fromM(t *testing.T, raw []byte) float64 {
	t.Helper()
	var head struct{ FromM float64 }
	if len(raw) < 4 {
		t.Fatalf("a place of %d bytes", len(raw))
	}
	if err := json.Unmarshal(raw[4:4+binary.LittleEndian.Uint32(raw)], &head); err != nil {
		t.Fatal(err)
	}
	return head.FromM
}

// A route's surroundings say where it runs, and a crew is promised that it is
// never told: they go to the owner alone, on the crew's road too.
func TestAPlaceGoesToItsOwnerAlone(t *testing.T) {
	c := placed(t)
	status, raw, head := c.place(t, "alice", "")
	if status != http.StatusOK || head.Get("Content-Encoding") != "" {
		t.Fatalf("the owner: %d %s", status, raw)
	}
	// A browser's cache does not ask who is signed in.
	if kept := head.Get("Cache-Control"); kept != "private, no-store" {
		t.Errorf("the browser may keep it: %q", kept)
	}
	if from := fromM(t, raw); from != 0 {
		t.Errorf("the owner's line starts at %.0f m", from)
	}
	status, zipped, head := c.place(t, "alice", "gzip, br")
	z, err := gzip.NewReader(bytes.NewReader(zipped))
	if status != http.StatusOK || head.Get("Content-Encoding") != "gzip" || err != nil {
		t.Fatalf("zipped: %d %v", status, err)
	}
	if again, _ := io.ReadAll(z); !bytes.Equal(again, raw) {
		t.Error("zipped, it is another place")
	}

	status, raw, _ = c.place(t, "alice", "", "?cut=1")
	if status != http.StatusOK {
		t.Fatalf("the owner on the crew's road: %d %s", status, raw)
	}
	if from := fromM(t, raw); from < 1000 {
		t.Errorf("the crew's road starts at %.0f m, inside the hidden end", from)
	}

	c.plan(t)
	for _, who := range []string{"bob", "carol"} {
		if status, _, _ := c.place(t, who, "", "?cut=1"); status != http.StatusNotFound {
			t.Errorf("%s, whose route it is not: %d, want 404", who, status)
		}
	}
}

// A deleted route takes its place with it, out of the server's memory too.
func TestADeletedRoutesPlaceIsForgotten(t *testing.T) {
	c := placed(t)
	if status, raw, _ := c.place(t, "alice", ""); status != http.StatusOK {
		t.Fatalf("the owner: %d %s", status, raw)
	}
	if status, body := c.h.call(t, "alice", http.MethodDelete, "/api/routes/"+c.route, nil); status != http.StatusNoContent {
		t.Fatalf("deleting it: %d %v", status, body)
	}
	if len(c.h.svc.places.kept) != 0 {
		t.Error("its place is still kept")
	}
	if status, _, _ := c.place(t, "alice", ""); status != http.StatusNotFound {
		t.Errorf("its place is still served: %d", status)
	}
}

// No map, or none of this place: an answer the browser rides on with.
func TestARouteWithoutSurroundings(t *testing.T) {
	c := placed(t)
	c.h.svc.SetMap(geo.NewSource(t.TempDir()))
	if status, body := c.h.call(t, "alice", http.MethodGet, "/api/routes/"+c.route+"/place", nil); status != http.StatusNotFound || body["error"] != "not_found" {
		t.Errorf("a server with no map: %d %v", status, body)
	}
	c.h.svc.SetMap(nil)
	if status, _, _ := c.place(t, "alice", ""); status != http.StatusNotFound {
		t.Errorf("a server never given one: %d", status)
	}
	if status, _ := c.h.call(t, "alice", http.MethodGet, "/api/routes/00000000-0000-0000-0000-000000000001/place", nil); status != http.StatusNotFound {
		t.Errorf("a route nobody has: %d", status)
	}
}

func TestPlacesKeptAreTheLatestAskedFor(t *testing.T) {
	c := newPlaceCache()
	for i := range placesKept {
		c.put(strconv.Itoa(i), builtPlace{})
	}
	c.get(strconv.Itoa(0))
	c.put("new", builtPlace{})
	if _, ok := c.get(strconv.Itoa(0)); !ok {
		t.Error("the one just asked for went")
	}
	if _, ok := c.get(strconv.Itoa(1)); ok || len(c.kept) != placesKept {
		t.Errorf("the one longest unasked stayed, %d kept", len(c.kept))
	}
}
