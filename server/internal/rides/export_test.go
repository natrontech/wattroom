package rides

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/muktihari/fit/decoder"
	"github.com/muktihari/fit/profile/filedef"
	"github.com/natrontech/wattroom/server/internal/store"
)

func exportRequest(t *testing.T, h *harness, user, id string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/rides/"+id+"/export", nil)
	if user != "" {
		r.Header.Set("X-Test-User", user)
	}
	w := httptest.NewRecorder()
	h.mux.ServeHTTP(w, r)
	return w
}

func TestExportOwnerGetsValidFIT(t *testing.T) {
	h := setup(t)
	body := strings.ReplaceAll(rideBody(120, 200), `{"watts":200,"cadence":90}`, `{"watts":200,"cadence":90,"hr":150}`)
	status, result := call(t, h.mux, "alice", http.MethodPost, "/api/rides", body)
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, result)
	}
	id, ok := result["id"].(string)
	if !ok || id == "" {
		t.Fatalf("create returned no ride id: %v", result)
	}
	w := exportRequest(t, h, "alice", id)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Content-Type"); got != "application/vnd.ant.fit" {
		t.Fatalf("content type = %q", got)
	}
	// Named by the day and the workout (#1549), never by the uuid.
	if cd := w.Header().Get("Content-Disposition"); !strings.HasSuffix(cd, `-openers.fit"`) || !strings.Contains(cd, "wattroom-20") {
		t.Fatalf("export filename: %q", cd)
	}
	if w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("download headers missing: %v", w.Header())
	}
	data, err := io.ReadAll(w.Body)
	if err != nil {
		t.Fatal(err)
	}
	fit, err := decoder.New(bytes.NewReader(data)).Decode()
	if err != nil {
		t.Fatalf("decode FIT: %v", err)
	}
	records := filedef.NewActivity(fit.Messages...).Records
	if len(records) != 120 {
		t.Fatalf("records = %d", len(records))
	}
	if records[0].Power != 200 || records[0].Cadence != 90 || records[0].HeartRate != 150 {
		t.Fatalf("first record = %+v", records[0])
	}
}

// A download is named by the rider's own day (#2063): an evening ride in Los
// Angeles is already tomorrow in UTC, and its files carried tomorrow's date.
func TestDownloadsAreNamedByTheRidersDay(t *testing.T) {
	h := setup(t)
	alice, zone := h.users.ByToken["alice"], "America/Los_Angeles"
	alice.Timezone = &zone
	h.users.ByToken["alice"] = alice
	start := time.Now().UTC().Truncate(24*time.Hour).AddDate(0, 0, -2).Add(3 * time.Hour)
	status, body := call(t, h.mux, "alice", http.MethodPost, "/api/rides", rideBodyAt(120, 200, start))
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, body)
	}
	want := "wattroom-" + start.AddDate(0, 0, -1).Format(time.DateOnly) + "-"
	for _, file := range []string{"export", "card.png"} {
		r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, fmt.Sprintf("/api/rides/%v/%s", body["id"], file), nil)
		r.Header.Set("X-Test-User", "alice")
		w := httptest.NewRecorder()
		h.mux.ServeHTTP(w, r)
		if cd := w.Header().Get("Content-Disposition"); w.Code != http.StatusOK || !strings.Contains(cd, want) {
			t.Errorf("%s: %d %q, want %s", file, w.Code, cd, want)
		}
	}
}

func TestExportAuthorizationAndIDs(t *testing.T) {
	h := setup(t)
	id := h.save(t, "alice", 120, 200)
	if status, _ := call(t, h.mux, "alice", http.MethodPatch, "/api/rides/"+id, `{"sharedWithFriends":true}`); status != http.StatusOK {
		t.Fatalf("share: %d", status)
	}
	if w := exportRequest(t, h, "", id); w.Code != http.StatusUnauthorized {
		t.Errorf("anonymous = %d", w.Code)
	}
	if w := exportRequest(t, h, "bob", id); w.Code != http.StatusNotFound {
		t.Errorf("other user = %d", w.Code)
	}
	for _, tc := range []struct {
		name, id string
		want     int
	}{{"invalid", "nope", 400}, {"missing", "00000000-0000-0000-0000-000000000000", 404}} {
		t.Run(tc.name, func(t *testing.T) {
			if w := exportRequest(t, h, "alice", tc.id); w.Code != tc.want {
				t.Errorf("status = %d, want %d", w.Code, tc.want)
			}
		})
	}
}

func TestExportEmptyAndCorruptSamples(t *testing.T) {
	h := setup(t)
	for _, tc := range []struct {
		name string
		blob []byte
		want int
	}{{"empty", []byte{}, 404}, {"corrupt", []byte("not samples"), 500}} {
		t.Run(tc.name, func(t *testing.T) {
			id := h.save(t, "alice", 120, 200)
			uid, _ := store.ParseUUID(id)
			if _, err := h.store.Pool.Exec(t.Context(), "update rides set samples = $1 where id = $2", tc.blob, uid); err != nil {
				t.Fatal(err)
			}
			if w := exportRequest(t, h, "alice", id); w.Code != tc.want {
				t.Errorf("status = %d, want %d", w.Code, tc.want)
			}
		})
	}
}

// A lapped road ride's own .fit (#4269): out up the road and back down it,
// its distance grows through the turn and ends on the ride's distance_m, the
// replay's, rather than on the metres the client sent.
func TestExportOfALappedRoadRideEndsOnItsDistance(t *testing.T) {
	h := setup(t)
	routeID, _ := storeRoute(t, h, "alice")
	status, got := call(t, h.mux, "alice", http.MethodPost, "/api/rides", lappedRide(routeID,
		lapJSON{lap: 0, seconds: 60, from: 1000, mps: 8},
		lapJSON{lap: 1, reverse: true, seconds: 60, from: 1480, mps: -8}))
	if status != http.StatusCreated {
		t.Fatalf("an out-and-back: %d %v", status, got)
	}
	id, _ := got["id"].(string)
	s := readSummary(t, h, id)
	if s.distanceM == nil {
		t.Fatal("the ride kept no distance")
	}
	w := exportRequest(t, h, "alice", id)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", w.Code, w.Body.String())
	}
	fit, err := decoder.New(w.Body).Decode()
	if err != nil {
		t.Fatalf("decode FIT: %v", err)
	}
	activity := filedef.NewActivity(fit.Messages...)
	records := activity.Records
	for i := 1; i < len(records); i++ {
		if records[i].Distance < records[i-1].Distance {
			t.Fatalf("record %d at %d cm, behind the %d cm before it", i, records[i].Distance, records[i-1].Distance)
		}
	}
	if got, want := int64(activity.Sessions[0].TotalDistance), int64(*s.distanceM)*100; got != want {
		t.Errorf("session distance %d cm, want the ride's %d", got, want)
	}
}
