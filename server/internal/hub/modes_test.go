package hub

import (
	"math"
	"math/rand"
	"testing"
	"time"

	"github.com/natrontech/wattroom/server/internal/protocol"
)

func fixedRng() *rand.Rand { return rand.New(rand.NewSource(42)) } //nolint:gosec // test determinism

func TestLavaBurnsLivesAndEliminates(t *testing.T) {
	l := newLava(gat(0), fixedRng())
	roster := backyardRoster()
	zone := l.zone
	low := zoneBounds[zone][0]
	inZone := int(low*200) + 5 // rider a (FTP 200) inside the called zone

	// b camps far outside the zone: 5 s grace, then a life per breach cycle.
	for sec := 1; sec <= 40; sec++ {
		l.advance(gat(sec), map[string]int{"a": inZone, "b": 900}, roster)
		if l.zone != zone {
			zone = l.zone
			low = zoneBounds[zone][0]
			inZone = int(low*200) + 5
		}
	}
	if l.lives["b"] >= lavaLives {
		t.Fatalf("no life burned: %d", l.lives["b"])
	}
	if !l.out["b"] || !l.done() {
		t.Fatalf("lava never ate the camper (lives=%d out=%v)", l.lives["b"], l.out["b"])
	}
	if l.state(gat(41)).Podium[0].Name != "A" {
		t.Fatalf("podium: %+v", l.podium)
	}
}

func TestGolfScoresDeviation(t *testing.T) {
	g := newGolf(gat(0), fixedRng())
	roster := backyardRoster()
	targetA := int(g.holePct * 200) // per-rider absolute targets: the same
	targetB := int(g.holePct * 300) // course shape at each rider's own FTP

	// Window is 20..30 s: a nails it, b misses by 50 W every second.
	for sec := 21; sec <= 29; sec++ {
		g.advance(gat(sec), map[string]int{"a": targetA, "b": targetB + 50}, roster)
	}
	g.advance(gat(31), map[string]int{"a": 0, "b": 0}, roster) // close the hole
	if g.strokes["a"] > 0.01 {                                 // float crumbs from pct*ftp, not real strokes
		t.Fatalf("perfect hole scored strokes: %v", g.strokes["a"])
	}
	if g.strokes["b"] < 40 {
		t.Fatalf("missed hole scored too few strokes: %v", g.strokes["b"])
	}
	// The next hole is announced after the gap, not the instant this one is
	// scored (#2234) — see TestGolfShowsTheMeterBetweenHoles.
	g.advance(gat(31+int(golfBetween/time.Second)), map[string]int{"a": 0, "b": 0}, roster)
	if g.hole != 2 {
		t.Fatalf("did not tee the next hole: %d", g.hole)
	}
	// The meter hides through the lead-in and window (SPEC).
	if st := g.state(g.holeAt.Add(-5 * time.Second)); !st.MeterHidden {
		t.Fatal("meter visible during lead-in")
	}
}

// playGolf rides a whole game: a hits every target, others ride what watts says.
func playGolf(t *testing.T, roster map[string]protocol.Rider, watts func(hole int, samples map[string]int, pct float64)) *golf {
	t.Helper()
	g := newGolf(gat(0), fixedRng())
	for sec := 1; sec < 3600 && !g.done(); sec++ {
		samples := map[string]int{"a": int(math.Round(g.holePct * float64(roster["a"].FtpWatts)))}
		watts(g.hole, samples, g.holePct)
		g.advance(gat(sec), samples, roster)
	}
	if !g.done() || g.hole != golfHoles {
		t.Fatalf("the course ended on hole %d, done=%v", g.hole, g.done())
	}
	return g
}

// Lowest total wins, so a hole a rider was not there for has to cost
// something, whichever end of the course they missed: a rider who turned up
// for the last hole won the game over one who had played all nine.
func TestGolfChargesTheHolesARiderMissed(t *testing.T) {
	for _, tc := range []struct {
		name  string
		plays func(hole int) bool
	}{
		{"joined for the last hole", func(hole int) bool { return hole == golfHoles }},
		{"left after the first", func(hole int) bool { return hole == 1 }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			roster := backyardRoster()
			// b plays as well as anyone can while there; a misses by 10 W.
			var asked, missed float64
			seen := 0
			g := playGolf(t, roster, func(hole int, samples map[string]int, pct float64) {
				samples["a"] += 10
				if tc.plays(hole) {
					samples["b"] = int(math.Round(pct * 300))
				} else if hole != seen {
					missed += pct * 300
				}
				if hole != seen {
					seen, asked = hole, asked+pct*300
				}
			})
			if missed <= 0 || missed >= asked {
				t.Fatalf("b missed %v W of the course's %v, so this proves nothing", missed, asked)
			}
			if got := g.strokes["b"]; math.Abs(got-missed) > 1 {
				t.Errorf("b has %v strokes for the holes missed, want %v", got, missed)
			}
			if len(g.podium) != 2 || g.podium[0].RiderID != "a" {
				t.Errorf("the rider who played all nine did not win: %+v", g.podium)
			}
		})
	}
}

// A rider who joins between two holes sees what they are behind at once, not
// a score of zero that leads the board until the next hole is in.
func TestGolfShowsALateRiderTheirStrokes(t *testing.T) {
	g := newGolf(gat(0), fixedRng())
	first := g.holePct
	g.advance(gat(31), map[string]int{"a": 200}, backyardRoster())
	g.advance(gat(32), map[string]int{"a": 200, "b": 300}, backyardRoster())
	if got, want := g.state(gat(32)).Riders["b"].Score, math.Round(first*300); got != want {
		t.Fatalf("a rider who missed hole 1 shows %v strokes, want %v", got, want)
	}
}

// SPEC: "meter hidden from 20 s before to hole end". The other side of that
// sentence is that between holes it is NOT hidden, and it never was (#2234):
// tee sets holeAt = teeTime + golfLeadIn, so the hidden span is exactly the
// lead-in plus the hole — and the tee fired the instant the previous hole was
// scored, which made the hidden spans touch. golfBetween existed and bought
// nothing. A rider played nine holes with no numbers at all, and the mode
// that hides the meter on purpose is the one where that looks intended.
func TestGolfShowsTheMeterBetweenHoles(t *testing.T) {
	g := newGolf(gat(0), fixedRng())
	roster := backyardRoster()

	// Hole 1: announced at 0, window 20..30.
	if st := g.state(gat(5)); !st.MeterHidden {
		t.Fatal("meter visible during the first lead-in")
	}
	if st := g.state(gat(25)); !st.MeterHidden {
		t.Fatal("meter visible during the hole")
	}
	g.advance(gat(31), map[string]int{"a": 200, "b": 300}, roster) // close it

	// The gap: hole 1 is scored, hole 2 is not announced, the meter is back.
	if g.hole != 1 {
		t.Fatalf("hole %d teed inside the gap", g.hole)
	}
	for _, sec := range []int{31, 40, 50} {
		if st := g.state(gat(sec)); st.MeterHidden {
			t.Errorf("meter still hidden %ds into the gap between holes", sec-31)
		}
	}

	// And it hides again as soon as the next hole is announced.
	g.advance(gat(51), map[string]int{"a": 200, "b": 300}, roster)
	if g.hole != 2 {
		t.Fatalf("hole 2 was not announced after the gap: hole %d", g.hole)
	}
	if st := g.state(gat(51)); !st.MeterHidden {
		t.Error("meter still visible once hole 2 was announced")
	}
	if g.holeAt != gat(51).Add(golfLeadIn) {
		t.Errorf("hole 2 opens at %v, want %v — the lead-in is what the rider is told", g.holeAt, gat(51).Add(golfLeadIn))
	}
}

func TestRouletteScoresBestAcrossSprints(t *testing.T) {
	r := newRoulette(gat(0), fixedRng())
	roster := backyardRoster()
	// Drive time forward far enough to consume all five sprints.
	watts := map[string]int{"a": 400, "b": 700}
	for sec := 1; sec < 3600 && !r.done(); sec++ {
		r.advance(gat(sec), watts, roster)
	}
	if !r.done() {
		t.Fatal("roulette never finished five sprints")
	}
	if r.podium[0].Name != "B" {
		t.Fatalf("podium: %+v", r.podium)
	}
	if r.podium[0].Wkg < 8 { // 700/80 = 8.75
		t.Fatalf("score: %+v", r.podium[0])
	}
}

func TestPointsRaceAwards(t *testing.T) {
	p := newPointsRace(gat(0), fixedRng())
	roster := backyardRoster()
	// a holds one zone forever (streak points); b sprints harder (sprint points).
	for sec := 1; sec < 3600 && !p.done(); sec++ {
		p.advance(gat(sec), map[string]int{"a": 130, "b": 600}, roster)
	}
	if !p.done() {
		t.Fatal("points race never ended")
	}
	if p.points["b"] < 5*float64(pointsSprints) {
		t.Fatalf("sprint points missing: %v", p.points["b"])
	}
	if p.points["a"] < 2 {
		t.Fatalf("zone streak never paid: %v", p.points["a"])
	}
	if p.podium[0].Name != "B" {
		t.Fatalf("podium: %+v", p.podium)
	}
}

// Not pedalling read as Zone 1 and paid the zone streak every interval.
func TestPointsRacePaysTheZoneStreakToWhoRodeIt(t *testing.T) {
	for name, tc := range map[string]struct {
		watts, atSixty int // atSixty is the reading in the interval's second 60
		want           float64
	}{
		"held Zone 2":                    {130, 130, 1},
		"soft-pedalled Zone 1":           {80, 80, 1},
		"never pedalled":                 {0, 0, 0},
		"left the zone for a second":     {130, 230, 0},
		"stopped pedalling for a second": {80, 0, 0},
		"started pedalling at sixty":     {0, 80, 0},
	} {
		t.Run(name, func(t *testing.T) {
			p := newPointsRace(gat(0), fixedRng())
			p.roulette.nextAt = gat(3600) // no sprint in the way
			for sec := 1; sec <= 121; sec++ {
				watts := tc.watts
				if sec == 60 {
					watts = tc.atSixty
				}
				p.advance(gat(sec), map[string]int{"a": watts}, backyardRoster())
			}
			if p.interval != 2 || p.points["a"] != tc.want {
				t.Fatalf("interval %d, %v points; want interval 2, %v", p.interval, p.points["a"], tc.want)
			}
		})
	}
}

func TestPointsRaceAwardsFinalSprint(t *testing.T) {
	p := newPointsRace(gat(0), fixedRng())
	p.roulette.sprintNo = rouletteSprints
	p.roulette.window = &sprint{startsAt: gat(1), endsAt: gat(15), samples: map[string][]sprintSample{"a": consecutive(300, 300, 300, 300, 300), "b": consecutive(600, 600, 600, 600, 600)}}
	p.advance(gat(16), map[string]int{"a": 300, "b": 600}, backyardRoster())
	if !p.finished || p.points["a"] != 3 || p.points["b"] != 8 {
		t.Fatalf("last sprint points: a=%v b=%v; expected 3 and 8", p.points["a"], p.points["b"])
	}
	if len(p.podium) != 2 || p.podium[0].RiderID != "b" {
		t.Fatalf("podium: %+v", p.podium)
	}
	p.advance(gat(17), nil, backyardRoster())
	if p.points["b"] != 8 {
		t.Fatalf("final sprint paid twice: %v", p.points["b"])
	}
}

// A rider who leaves must not move the front to somebody else (#1577), unless
// the front is who left: then it is the next in line's.
func TestRelayKeepsTheFrontWhenARiderLeaves(t *testing.T) {
	for _, tc := range []struct {
		name        string
		front       int
		leaves, now string
	}{
		{"ahead of the front", 2, "a", "c"},
		{"behind the front", 0, "b", "a"},
		{"the front", 1, "b", "c"},
		{"the front, last in line", 2, "c", "a"},
		{"nobody in the line", 1, "stranger", "b"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newRelay(gat(0), fixedRng())
			for _, id := range []string{"a", "b", "c"} {
				r.advance(gat(1), map[string]int{id: 100}, nil)
			}
			r.front = tc.front
			r.withdraw(tc.leaves)
			if got := r.leader(); got != tc.now {
				t.Fatalf("%q is on front, want %q", got, tc.now)
			}
			before := r.distance
			r.advance(gat(2), map[string]int{tc.now: 250}, nil)
			if r.distance != before+250 {
				t.Fatalf("the front's second added %v, want 250", r.distance-before)
			}
		})
	}
	t.Run("everyone", func(t *testing.T) {
		r := newRelay(gat(0), fixedRng())
		r.advance(gat(1), map[string]int{"a": 100}, nil)
		r.withdraw("a")
		r.advance(gat(200), nil, nil)
		if got := r.leader(); got != "" {
			t.Fatalf("%q leads an empty paceline", got)
		}
	})
}

func TestRelayRotatesAndAccumulates(t *testing.T) {
	r := newRelay(gat(0), fixedRng())
	roster := backyardRoster()
	for sec := 1; sec <= 200; sec++ {
		r.advance(gat(sec), map[string]int{"a": 220, "b": 330}, roster)
	}
	if r.distance == 0 {
		t.Fatal("no distance accumulated")
	}
	st := r.state(gat(201))
	fronts := 0
	for _, rider := range st.Riders {
		if rider.OnFront {
			fronts++
			if rider.TargetPct != relayFrontPct {
				t.Fatalf("front target: %v", rider.TargetPct)
			}
		} else if rider.TargetPct != relayRestPct {
			t.Fatalf("rest target: %v", rider.TargetPct)
		}
	}
	if fronts != 1 {
		t.Fatalf("paceline has %d riders on front", fronts)
	}
	if r.front == 0 && r.rotateAt.Before(gat(200)) {
		t.Fatal("never rotated")
	}
	if r.done() {
		t.Fatal("a relay has no natural end")
	}
}

// Construction is not coverage (#2371): a registry test that only built each
// mode left Points Race's state() unrun while three tests named the mode. So
// every mode takes a tick here and must report its own name back, with a
// rider entry for each rider that pedalled.
func TestFullRegistry(t *testing.T) {
	for _, mode := range []string{"backyard-ramp", "collective-ramp", "floor-is-lava", "watt-golf", "sprint-roulette", "points-race", "team-relay"} {
		t.Run(mode, func(t *testing.T) {
			game := newGameMode(mode, gat(0))
			if game == nil {
				t.Fatalf("registry missing %s", mode)
			}
			game.advance(gat(1), map[string]int{"a": 160, "b": 240}, backyardRoster())
			state := game.state(gat(1))
			if state.Mode != mode {
				t.Fatalf("state reports mode %q", state.Mode)
			}
			if len(state.Riders) != 2 {
				t.Fatalf("riders %+v, want one per rider that pedalled", state.Riders)
			}
		})
	}
}
