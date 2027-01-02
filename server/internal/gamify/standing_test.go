package gamify

import (
	"slices"
	"testing"
	"time"

	"github.com/natrontech/wattroom/server/internal/stats"
	"github.com/natrontech/wattroom/server/internal/store"
)

type standingHeard struct {
	rider  string
	xp     int64
	streak int
	badges []string
	calls  int
}

func (s *standingHeard) SetStanding(riderID string, totalXp int64, streakWeeks int, badges []string) {
	s.rider, s.xp, s.streak, s.badges = riderID, totalXp, streakWeeks, badges
	s.calls++
}

// A saved ride's level and rider streak reach the rooms after its badges are
// judged, so the badge's XP is in the level the room celebrates.
func TestARideSavedTellsTheRoomsTheRidersStanding(t *testing.T) {
	s, _, alice, _ := setup(t)
	heard := &standingHeard{}
	s.SetStanding(heard)
	// The streak skips a ride started over a week before the week it was saved
	// in, and Postgres stamps the save with the real clock, so the rides sit
	// around today: a fixed date drops out of the streak a week later.
	now := time.Now().UTC()
	s.now = func() time.Time { return now }
	// Last week and this one: a streak of two weeks.
	addRide(t, s, alice, now.AddDate(0, 0, -7), 3600, 600, 600)
	addRide(t, s, alice, now, 3600, 600, 600)

	s.rideSaved(t.Context(), alice.ID, stats.RideFacts{Seconds: 3600, AboveFtpSec: sufferfestSec})
	if !slices.Equal(heard.badges, []string{keySufferfest}) {
		t.Fatalf("heard the badges %v, want the one the ride earned", heard.badges)
	}
	s.rideSaved(t.Context(), alice.ID, stats.RideFacts{Seconds: 3600, AboveFtpSec: sufferfestSec})
	if len(heard.badges) != 0 {
		t.Fatalf("a badge already on the shelf was told again: %v", heard.badges)
	}

	badge, _ := byKey(keySufferfest)
	if heard.calls != 2 || heard.rider != store.UUIDString(alice.ID) {
		t.Fatalf("heard %+v, want alice twice", heard)
	}
	if want := int64(1200 + badge.XP); heard.xp != want {
		t.Fatalf("level read at %d XP, want %d with the badge's", heard.xp, want)
	}
	if heard.streak != 2 {
		t.Fatalf("streak %d weeks, want 2", heard.streak)
	}
}

// Chilling levels a rider up too: a paid block reaches their screens with the
// badge it earned, and a block that paid nothing says nothing.
func TestALoungeBlockTellsTheRidersStanding(t *testing.T) {
	s, _, alice, _ := setup(t)
	heard := &standingHeard{}
	s.SetStanding(heard)
	id := store.UUIDString(alice.ID)
	at := time.Date(2026, 9, 2, 8, 0, 0, 0, time.UTC)
	hour, _ := byKey(keyWarmSeat)
	blocks := hour.Need / blockMinutes
	for i := range blocks {
		s.LoungeBlock(t.Context(), id, 10, at.Add(time.Duration(i)*5*time.Minute))
	}
	if heard.calls != blocks || heard.xp != int64(blocks*10+hour.XP) || !slices.Equal(heard.badges, []string{keyWarmSeat}) {
		t.Fatalf("after an hour heard %+v, want %d XP and the hour's badge", heard, blocks*10+hour.XP)
	}
	s.LoungeBlock(t.Context(), id, 10, at) // the first minute, again
	if heard.calls != blocks {
		t.Fatal("a replayed minute was told as news")
	}
}
