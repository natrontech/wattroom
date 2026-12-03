package stats

import (
	"archive/zip"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/natrontech/wattroom/server/internal/store/storetest"
)

// goZoneNames is every zone name Go's own tzdata carries: the zip the server
// embeds through time/tzdata, so every name PUT /api/me/timezone accepts.
// `go test` puts its own toolchain first on the test's PATH.
func goZoneNames(t *testing.T) []string {
	t.Helper()
	root, err := exec.CommandContext(t.Context(), "go", "env", "GOROOT").Output()
	if err != nil {
		t.Fatalf("go env GOROOT: %v", err)
	}
	zr, err := zip.OpenReader(filepath.Join(strings.TrimSpace(string(root)), "lib", "time", "zoneinfo.zip"))
	if err != nil {
		t.Fatalf("Go's tzdata: %v", err)
	}
	defer func() { _ = zr.Close() }()
	names := make([]string, 0, len(zr.File))
	for _, f := range zr.File {
		names = append(names, f.Name)
	}
	return names
}

// Every zone name Go loads and Postgres refuses maps to one Postgres knows
// with the same clock. Chrome reports ICU's old names (Asia/Calcutta), the
// postgres:18 image dropped them, and an unmapped one 500'd the rider's own
// page and lost their streak bonus. A Go or a Postgres upgrade that moves a
// name fails here, not on a rider.
func TestLegacyZonesCoverWhatPostgresRefuses(t *testing.T) {
	st := storetest.Open(t)
	refused := func(name string) bool {
		_, err := st.Pool.Exec(t.Context(), "select now() at time zone $1::text", name)
		return err != nil
	}
	names := goZoneNames(t)
	if len(names) < 400 {
		t.Fatalf("Go's tzdata lists %d names, want the whole database", len(names))
	}
	for _, name := range names {
		if _, mapped := legacyZones[name]; !mapped && refused(name) {
			t.Errorf("Postgres refuses %q and legacyZones does not map it", name)
		}
	}
	for legacy, current := range legacyZones {
		if refused(current) {
			t.Errorf("%q maps to %q, which Postgres refuses too", legacy, current)
		}
		from, err := time.LoadLocation(legacy)
		if err != nil {
			t.Errorf("Go does not know %q: drop it from legacyZones", legacy)
			continue
		}
		to := mustLoad(t, current)
		// The same clock on every day from 2020 to 2035: the rider's day
		// starts where it did before the rename.
		for at := time.Date(2020, 1, 1, 12, 0, 0, 0, time.UTC); at.Year() < 2035; at = at.Add(24 * time.Hour) {
			_, was := at.In(from).Zone()
			_, is := at.In(to).Zone()
			if was != is {
				t.Errorf("%q and %q disagree on %s", legacy, current, at.Format(time.DateOnly))
				break
			}
		}
	}
}
