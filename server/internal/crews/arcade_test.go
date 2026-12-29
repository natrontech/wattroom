package crews

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

func TestArcadeSavesBestPerGameAndDay(t *testing.T) {
	h := setup(t)
	crew := crewWith(t, h)
	post := func(body string) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/crews/"+crew+"/arcade", strings.NewReader(body))
		req.Header.Set("X-Test-User", "alice")
		w := httptest.NewRecorder()
		h.mux.ServeHTTP(w, req)
		return w.Code
	}
	for _, tc := range []struct {
		body string
		want int
	}{
		{`{"game":"bergpreis","score":300}`, http.StatusNoContent},
		{`{"game":"bergpreis","score":120}`, http.StatusNoContent},
		{`{"game":"darts","score":95}`, http.StatusNoContent},
		{`{"game":"darts","score":181}`, http.StatusBadRequest},
		{`{"game":"bergpreis","score":99999}`, http.StatusBadRequest},
		{`{"game":"pinball","score":10}`, http.StatusBadRequest},
		{`{"score":10}`, http.StatusBadRequest},
		{`{"game":"feedzone","score":-1}`, http.StatusBadRequest},
		{`{"game":"toeggeli","score":3}`, http.StatusBadRequest},
	} {
		if got := post(tc.body); got != tc.want {
			t.Errorf("%s: %d, want %d", tc.body, got, tc.want)
		}
	}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/crews/"+crew+"/arcade", nil)
	req.Header.Set("X-Test-User", "alice")
	w := httptest.NewRecorder()
	h.mux.ServeHTTP(w, req)
	var out arcadeView
	if err := json.NewDecoder(w.Body).Decode(&out); err != nil {
		t.Fatalf("decoding the cabinet: %v", err)
	}
	day, seed := arcadeDay(time.Now())
	if out.Day != day.Format(time.DateOnly) || out.Seed != seed {
		t.Errorf("course %s/%d, want %s/%d", out.Day, out.Seed, day.Format(time.DateOnly), seed)
	}
	berg := out.Games["bergpreis"]
	if len(berg.Top) != 1 || berg.Top[0].Score != 300 || berg.Best != 300 || len(berg.Today) != 1 {
		t.Errorf("bergpreis holds %+v", berg)
	}
	if feed, ok := out.Games["feedzone"]; !ok || len(feed.Top) != 0 || feed.Top == nil {
		t.Errorf("an unplayed game still has an empty board: %+v", feed)
	}
	if len(out.Cup) != 1 || out.Cup[0].Wins != 2 {
		t.Errorf("two games won today: %+v", out.Cup)
	}
}

// The hub hands a won match over and hears nothing back, so a win that is not
// kept is only a line in the log: this is what would notice.
func TestToeggeliWinsLandOnTheCrewsBoard(t *testing.T) {
	h := setup(t)
	crew := h.newCrew(t, "alice", "Velvet Hammer")
	h.join(t, "bob", crew)
	table := store.UUIDString(h.voice(t, crew))
	alice, bob := h.users.ByToken["alice"].ID, h.users.ByToken["bob"].ID
	// Bob won four matches a month ago: his total, but not his day or week.
	day, _ := arcadeDay(time.Now())
	if _, err := h.store.Pool.Exec(t.Context(),
		"insert into crew_arcade_scores (crew_id, game, user_id, day, score) values ($1, 'toeggeli', $2, $3, 4)",
		crew.ID, bob, day.AddDate(0, 0, -30)); err != nil {
		t.Fatalf("an old win: %v", err)
	}

	heard := &countingPresence{}
	h.svc.SetPresence(heard)
	// No such rider, no such channel: neither may land anywhere or stop the rest.
	h.svc.Won(table, "nobody")
	h.svc.Won(store.UUIDString(alice), store.UUIDString(alice))
	// Two tables can end in the same moment, so the wins are not in a row.
	for range 3 {
		h.svc.Won(table, store.UUIDString(alice))
	}
	h.svc.Won(table, store.UUIDString(bob))
	for deadline := time.Now().Add(5 * time.Second); heard.count() < 4; time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("the crew heard of %d wins, want 4", heard.count())
		}
	}

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, crewPath(crew, "/arcade"), nil)
	req.Header.Set("X-Test-User", "alice")
	w := httptest.NewRecorder()
	h.mux.ServeHTTP(w, req)
	var out arcadeView
	if err := json.NewDecoder(w.Body).Decode(&out); err != nil {
		t.Fatalf("decoding the cabinet: %v", err)
	}
	board := out.Games["toeggeli"]
	if got := standings(board.Top); got != "bob 5, alice 3" {
		t.Errorf("all time: %s, want bob 5, alice 3", got)
	}
	if got := standings(board.Today); got != "alice 3, bob 1" {
		t.Errorf("today: %s, want alice 3, bob 1", got)
	}
	if board.Best != 3 {
		t.Errorf("alice's own wins: %d, want 3", board.Best)
	}
	if len(out.Cup) != 2 || out.Cup[0].Name != "alice" || out.Cup[0].Wins != 3 || out.Cup[1].Wins != 1 {
		t.Errorf("this week's cup: %+v, want alice 3, bob 1", out.Cup)
	}
}

func standings(board []arcadeEntry) string {
	out := make([]string, len(board))
	for i, e := range board {
		out[i] = fmt.Sprintf("%s %d", e.Name, e.Score)
	}
	return strings.Join(out, ", ")
}

func TestArcadeBoardKeepsTheBestFive(t *testing.T) {
	day := time.Date(2026, 11, 4, 0, 0, 0, 0, time.UTC)
	rider := func(n byte) pgtype.UUID { return pgtype.UUID{Bytes: [16]byte{n}, Valid: true} }
	var bests []db.CrewArcadeBestsRow
	for i, r := range []struct {
		name  string
		score int32
	}{{"f", 40}, {"late", 90}, {"early", 90}, {"a", 100}, {"d", 60}, {"c", 70}} {
		// Each an hour before the one above, so "early" beat "late" to 90.
		at := day.Add(time.Duration(10-i) * time.Hour)
		bests = append(bests, db.CrewArcadeBestsRow{
			Game: "bergpreis", UserID: rider(byte(i + 1)), DisplayName: r.name, Score: r.score, //nolint:gosec // six riders
			SetAt: pgtype.Timestamptz{Time: at, Valid: true},
		})
	}
	week := []db.CrewArcadeSinceRow{
		{Game: "bergpreis", UserID: rider(5), DisplayName: "d", Score: 60, Day: pgtype.Date{Time: day.AddDate(0, 0, -1), Valid: true}},
		{Game: "bergpreis", UserID: rider(1), DisplayName: "f", Score: 40, Day: pgtype.Date{Time: day, Valid: true}},
	}
	board := arcadeOf(store.UUIDString(rider(1)), day, bests, week, nil)["bergpreis"]
	if got := standings(board.Top); got != "a 100, early 90, late 90, c 70, d 60" {
		t.Errorf("top %s, want the best five, the earlier of two equal scores first", got)
	}
	if got := standings(board.Today); got != "f 40" {
		t.Errorf("today %s, want only the run of the day", got)
	}
	if board.Best != 40 {
		t.Errorf("own best %d, want 40 though five riders are ahead", board.Best)
	}
}

func TestArcadeWeekStartsMonday(t *testing.T) {
	for _, tc := range []struct{ day, monday string }{
		{"2026-11-09", "2026-11-09"}, // a Monday
		{"2026-11-07", "2026-11-02"}, // a Saturday
		{"2026-11-08", "2026-11-02"}, // a Sunday
	} {
		day, _ := time.Parse(time.DateOnly, tc.day)
		if got := arcadeWeek(day).Format(time.DateOnly); got != tc.monday {
			t.Errorf("%s: week from %s, want %s", tc.day, got, tc.monday)
		}
	}
}

func TestCupCountsDaysWon(t *testing.T) {
	alice, bob := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	at := func(day string, minute int) (pgtype.Date, pgtype.Timestamptz) {
		d, _ := time.Parse(time.DateOnly, day)
		return pgtype.Date{Time: d, Valid: true}, pgtype.Timestamptz{Time: d.Add(time.Duration(minute) * time.Minute), Valid: true}
	}
	row := func(game string, who pgtype.UUID, name, day string, minute int, score int32) db.CrewArcadeSinceRow {
		d, ts := at(day, minute)
		return db.CrewArcadeSinceRow{Game: game, UserID: who, DisplayName: name, Day: d, Score: score, SetAt: ts}
	}
	cup := cupOf([]db.CrewArcadeSinceRow{
		row("bergpreis", alice, "Alice", "2026-11-02", 1, 500),
		row("bergpreis", bob, "Bob", "2026-11-02", 2, 400),
		row("bergpreis", bob, "Bob", "2026-11-03", 1, 700),
		// A tie goes to whoever got there first.
		row("darts", alice, "Alice", "2026-11-03", 5, 60),
		row("darts", bob, "Bob", "2026-11-03", 4, 60),
		row("feedzone", bob, "Bob", "2026-11-04", 1, 90),
		// Every match won at the table counts, not just the day's most.
		row("toeggeli", alice, "Alice", "2026-11-04", 1, 3),
		row("toeggeli", bob, "Bob", "2026-11-04", 2, 1),
	})
	if len(cup) != 2 || cup[0].Name != "Alice" || cup[0].Wins != 4 || cup[1].Wins != 4 {
		t.Errorf("cup %+v, want Alice 4, Bob 4, by name on a tie", cup)
	}
}
