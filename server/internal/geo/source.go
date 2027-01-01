package geo

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// ErrNoMap is a server whose operator keeps no copy of the map.
var ErrNoMap = errors.New("geo: this server has no map")

// The two files of a map directory (deploy/README.md "The map").
const (
	TilesFile  = "map.pmtiles"
	GroundFile = "ground.pmtiles"
)

// Source is the operator's map directory: empty until they fill it, and filled
// anew under a running server. Both are noticed when a place is next built.
type Source struct {
	dir string
	mu  sync.Mutex
	m   *Map
	of  [2]stamp
}

// stamp is how a file is known again.
type stamp struct {
	at   time.Time
	size int64
}

// NewSource reads nothing yet.
func NewSource(dir string) *Source { return &Source{dir: dir} }

// Map is the map as the directory now holds it.
func (s *Source) Map() (*Map, error) {
	tiles, ground := filepath.Join(s.dir, TilesFile), filepath.Join(s.dir, GroundFile)
	var of [2]stamp
	for i, name := range []string{tiles, ground} {
		info, err := os.Stat(name)
		if errors.Is(err, fs.ErrNotExist) {
			return nil, ErrNoMap
		}
		if err != nil {
			return nil, err
		}
		of[i] = stamp{info.ModTime(), info.Size()}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.m != nil && s.of == of {
		return s.m, nil
	}
	m, err := OpenMap(tiles, ground)
	if err != nil {
		return nil, err
	}
	// The one before is not closed here: a place may still be reading it, and
	// the runtime closes a file nobody holds.
	s.m, s.of = m, of
	return m, nil
}
