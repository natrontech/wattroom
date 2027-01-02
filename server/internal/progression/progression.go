// Package progression is the read side of the training-analysis layer (#222):
// one endpoint serving cross-ride trends from ride summary columns. Formulas
// stay in internal/stats; the sample blobs are never read here.
package progression

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"sort"
	"time"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/stats"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

type UserSource interface {
	User(r *http.Request) (db.User, bool)
	RequireUser(w http.ResponseWriter, r *http.Request, refusal string) (db.User, bool)
}

type Service struct {
	store *store.Store
	users UserSource
	log   *slog.Logger
}

func New(st *store.Store, users UserSource, log *slog.Logger) *Service {
	return &Service{store: st, users: users, log: log}
}

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/progression", s.handleGet)
}

type curveJSON struct {
	D30 stats.Curve `json:"d30"`
	D90 stats.Curve `json:"d90"`
	All stats.Curve `json:"all"`
}

type rideTrendJSON struct {
	ID        string  `json:"id"`
	Date      string  `json:"date"`
	Seconds   int     `json:"seconds"`
	Kj        int     `json:"kj"`
	Execution float64 `json:"execution"`
	// False for a ride whose workout prescribed nothing (#1143): its 0 is
	// "not scored", not a point on the trend (audit 2026-09-09).
	ExecutionScored bool `json:"executionScored"`
	Ftp             int  `json:"ftp"`
	Best20m         int  `json:"best20m,omitempty"`
	// The FTP this ride PRODUCED (#1572) — a ramp test's own number, absent
	// on every other ride. `Ftp` above is what the ride was scored against,
	// so a ramp carried the old value and the trend could not draw the one
	// event it exists for until the next ride.
	FtpAfter int `json:"ftpAfter,omitempty"`
}

type loadJSON struct {
	// Building = inside SPEC's 28-day cold start: values ship, but the UI
	// shows no form status yet — a 42-day average over a week of data
	// misreads as a dangerous ramp.
	Building bool              `json:"building"`
	Fitness  float64           `json:"fitness"`
	Fatigue  float64           `json:"fatigue"`
	FormPct  float64           `json:"formPct"`
	Zone     string            `json:"zone"`
	Series   []stats.FormPoint `json:"series"`
	// SPEC's "Suggested for today": a hint with its why, absent during the
	// cold start.
	Suggestion *stats.Suggestion `json:"suggestion,omitempty"`
}

// Response is the whole progression payload — one assembly (Summary) shared
// by GET /api/progression and the MCP tools (ADR-0017).
type Response struct {
	Curve curveJSON       `json:"curve"`
	Rides []rideTrendJSON `json:"rides"`
	// Current standing per SPEC: Category from the 90-day best 20-min w/kg.
	Category string    `json:"category"`
	WKg      float64   `json:"wkg"`
	Load     *loadJSON `json:"load,omitempty"` // absent with no ride history
}

// coldStartDays and seriesDays: docs/SPEC.md (Training load) and the /history
// chart window — roughly two Fitness time constants of context.
const (
	coldStartDays = 28
	seriesDays    = 120
)

// loc is the rider's own zone (#2063): a ride finished at 00:30 in Zurich is
// theirs on that day, not on the one UTC was still having.
func buildLoad(rows []db.ListUserProgressionRow, first, now time.Time, loc *time.Location) *loadJSON {
	if len(rows) == 0 {
		return nil
	}
	daily := dailyLoad(rows, loc)
	series := stats.FitnessSeries(daily, rows[0].StartedAt.Time, now, loc)
	if len(series) == 0 {
		return nil
	}
	last := series[len(series)-1]
	if len(series) > seriesDays {
		series = series[len(series)-seriesDays:]
	}
	formPct := 0.0
	if last.Fitness > 0 {
		formPct = last.Form / last.Fitness * 100
	}
	out := &loadJSON{
		// From the first ride ever, not the oldest in the window (#1689).
		Building: now.Sub(first) < coldStartDays*24*time.Hour,
		Fitness:  last.Fitness,
		Fatigue:  last.Fatigue,
		FormPct:  formPct,
		Zone:     stats.FormZone(formPct),
		Series:   series,
	}
	if !out.Building {
		fitness7dAgo := 0.0
		if len(series) >= 8 {
			fitness7dAgo = series[len(series)-8].Fitness
		}
		yesterday := daily[stats.DayStart(now, loc).AddDate(0, 0, -1).Format(time.DateOnly)]
		daysSinceLast := int(now.Sub(rows[len(rows)-1].StartedAt.Time).Hours() / 24)
		hardDays, justHard := hardDays(rows, now, loc)
		out.Suggestion = stats.SuggestToday(stats.Recent{
			FormPct: formPct, Fitness: last.Fitness, FitnessWeekAgo: fitness7dAgo,
			YesterdayLoad: yesterday, MedianRideLoad: medianRideLoad(rows),
			DaysSinceLast: daysSinceLast, HardDays: hardDays, JustHard: justHard,
		})
	}
	return out
}

// dailyLoad sums each ride's Load onto the day it was ridden — the rider's
// own day (#2063), so a ride at 00:30 is theirs and not the previous day's.
func dailyLoad(rows []db.ListUserProgressionRow, loc *time.Location) map[string]float64 {
	daily := make(map[string]float64, len(rows))
	for _, row := range rows {
		daily[stats.DayKey(row.StartedAt.Time, loc)] += stats.Load(
			int(row.NormWatts), int(row.FtpWatts), int(row.Seconds))
	}
	return daily
}

// hardDays counts the rider's own days with a hard ride among the last seven,
// today included, and says whether one was today or yesterday.
func hardDays(rows []db.ListUserProgressionRow, now time.Time, loc *time.Location) (days int, just bool) {
	hard := map[string]bool{}
	for _, row := range rows {
		if stats.Hard(int(row.NormWatts), int(row.FtpWatts), int(row.Seconds)) {
			hard[stats.DayKey(row.StartedAt.Time, loc)] = true
		}
	}
	today := stats.DayStart(now, loc)
	for ago := range 7 {
		if hard[today.AddDate(0, 0, -ago).Format(time.DateOnly)] {
			days++
			just = just || ago < 2
		}
	}
	return days, just
}

func medianRideLoad(rows []db.ListUserProgressionRow) float64 {
	loads := make([]float64, 0, len(rows))
	for _, row := range rows {
		if l := stats.Load(int(row.NormWatts), int(row.FtpWatts), int(row.Seconds)); l > 0 {
			loads = append(loads, l)
		}
	}
	if len(loads) == 0 {
		return 0
	}
	sort.Float64s(loads)
	return loads[len(loads)/2]
}

func (s *Service) handleGet(w http.ResponseWriter, r *http.Request) {
	// RequireUser (#1983): User() treats a database failure as signed-out,
	// and "unauthorized" is the one code the app never retries.
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	out, err := Summary(r.Context(), s.store.Queries, user)
	if err != nil {
		httpx.Fail(w, s.log, "progression summary failed", err, "Your progression could not be loaded.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// Summary assembles the rider's whole progression payload from summary
// columns — the one data path behind the HTTP endpoint and the MCP tools.
func Summary(ctx context.Context, q *db.Queries, user db.User) (Response, error) {
	bests, err := q.CurveBests(ctx, user.ID)
	if err != nil {
		return Response{}, fmt.Errorf("progression: curve bests: %w", err)
	}
	rows, err := q.ListUserProgression(ctx, user.ID)
	if err != nil {
		return Response{}, fmt.Errorf("progression: rides: %w", err)
	}
	// The query keeps the newest rides under its bound; the load model reads
	// oldest first (#1689).
	slices.Reverse(rows)
	first, err := q.FirstRideAt(ctx, user.ID)
	if err != nil {
		return Response{}, fmt.Errorf("progression: first ride: %w", err)
	}

	out := Response{
		Curve: curveJSON{
			D30: stats.Curve{Best5s: int(bests.D30Best5s), Best1m: int(bests.D30Best1m), Best3m: int(bests.D30Best3m),
				Best5m: int(bests.D30Best5m), Best12m: int(bests.D30Best12m), Best20m: int(bests.D30Best20m)},
			D90: stats.Curve{Best5s: int(bests.D90Best5s), Best1m: int(bests.D90Best1m), Best3m: int(bests.D90Best3m),
				Best5m: int(bests.D90Best5m), Best12m: int(bests.D90Best12m), Best20m: int(bests.D90Best20m)},
			All: stats.Curve{Best5s: int(bests.AllBest5s), Best1m: int(bests.AllBest1m), Best3m: int(bests.AllBest3m),
				Best5m: int(bests.AllBest5m), Best12m: int(bests.AllBest12m), Best20m: int(bests.AllBest20m)},
		},
		Rides:    make([]rideTrendJSON, 0, len(rows)),
		Category: protocol.Category(int(bests.D90Best20m), float64(user.WeightKg)),
		Load:     buildLoad(rows, first.Time, time.Now(), stats.Zone(user.Timezone)),
	}
	if user.WeightKg > 0 {
		out.WKg = float64(bests.D90Best20m) / float64(user.WeightKg)
	}
	for _, row := range rows {
		out.Rides = append(out.Rides, rideTrendJSON{
			ID:              store.UUIDString(row.ID),
			Date:            row.StartedAt.Time.Format(time.RFC3339),
			Seconds:         int(row.Seconds),
			Kj:              int(row.Kj),
			Execution:       float64(row.Execution),
			ExecutionScored: row.ExecutionScored,
			Ftp:             int(row.FtpWatts),
			Best20m:         int(row.Best20m),
			FtpAfter:        ftpAfterOf(row.FtpAfterWatts),
		})
	}
	return out, nil
}

// ftpAfterOf is the nullable column as the JSON wants it: absent, not zero,
// for the rides that produced no FTP — which is all of them but a ramp.
func ftpAfterOf(watts *int16) int {
	if watts == nil {
		return 0
	}
	return int(*watts)
}
