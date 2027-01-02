// Package plans is the rider's own plan (#4615): a workout from their shelf or
// WattRoom's library on a day, seen by them alone, and the training plan those
// days may belong to (training.go). The crew schedule (internal/crews) is the
// plan a crew sees and is mailed about; this one mails nobody. Home reads
// today's, the Workouts page the week's, and an agent writes it over MCP.
package plans

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/tokens"
	"github.com/natrontech/wattroom/server/internal/workout"
)

// UserSource resolves the signed-in user, the shape the shelf consumes.
type UserSource interface {
	RequireUser(w http.ResponseWriter, r *http.Request, signInMessage string) (db.User, bool)
}

// docs/spec/workouts.md "Your plan": the crew schedule's bounds (crew.md),
// three months out and 100 plans, so the two plans never disagree on how far
// ahead a rider can think. A read spans at most maxSpanDays.
const (
	maxUpcoming = 100
	maxSpanDays = 100
	dayLayout   = time.DateOnly
)

type Service struct {
	store *store.Store
	users UserSource
	log   *slog.Logger
	now   func() time.Time
}

func New(st *store.Store, users UserSource, log *slog.Logger) *Service {
	return &Service{store: st, users: users, log: log, now: time.Now}
}

func (s *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/plan", s.handleList)
	mux.HandleFunc("POST /api/plan", s.handleCreate)
	mux.HandleFunc("PUT /api/plan/{id}", s.handleMove)
	mux.HandleFunc("DELETE /api/plan/{id}", s.handleDelete)
	mux.HandleFunc("POST /api/plan/training", s.handleFollow)
	mux.HandleFunc("DELETE /api/plan/training/{id}", s.handleStop)
}

// PlanJSON is one planned day as the wire spells it.
type PlanJSON struct {
	ID  string `json:"id"`
	Day string `json:"day"` // YYYY-MM-DD, the rider's own date
	// The workout on the rider's shelf, or LibraryID: one of WattRoom's own,
	// which the web client holds. Never both.
	WorkoutID   string `json:"workoutId,omitempty"`
	LibraryID   string `json:"libraryId,omitempty"`
	WorkoutName string `json:"workoutName"`
	// The workout's length; absent where a road decides it.
	Minutes int `json:"minutes,omitempty"`
	// The coach that planned it (docs/spec/coach.md), absent for the rider's own.
	Coach *string `json:"coach,omitempty"`
	// The training plan this day belongs to.
	TrainingID string `json:"trainingId,omitempty"`
}

// window is the days a plan may land on. `day` is the rider's date and the
// server knows no zone, so the window reaches a day either side of the
// server's: a rider in UTC+14 is already a day ahead.
func (s *Service) window() (first, last time.Time) {
	today := s.now().UTC().Truncate(24 * time.Hour)
	return today.AddDate(0, 0, -1), today.AddDate(0, 3, 1)
}

func parseDay(raw string) (pgtype.Date, bool) {
	t, err := time.Parse(dayLayout, raw)
	if err != nil {
		return pgtype.Date{}, false
	}
	return pgtype.Date{Time: t, Valid: true}, true
}

func (s *Service) checkDay(w http.ResponseWriter, raw string) (pgtype.Date, bool) {
	day, ok := parseDay(raw)
	if !ok {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", "A day is a date like 2026-11-19.", "day")
		return day, false
	}
	first, last := s.window()
	if day.Time.Before(first) || day.Time.After(last) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"A ride is planned between today and three months out.", "day")
		return day, false
	}
	return day, true
}

func (s *Service) handleList(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	from, okFrom := parseDay(r.URL.Query().Get("from"))
	to, okTo := parseDay(r.URL.Query().Get("to"))
	if !okFrom || !okTo || to.Time.Before(from.Time) || to.Time.Sub(from.Time) > maxSpanDays*24*time.Hour {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request",
			fmt.Sprintf("Ask for from and to as dates like 2026-11-19, at most %d days apart.", maxSpanDays))
		return
	}
	plans, err := List(r.Context(), s.store.Queries, user.ID, from, to)
	if err != nil {
		httpx.Fail(w, s.log, "list plans failed", err, "Your plan could not be loaded.", "user", store.UUIDString(user.ID))
		return
	}
	out := make([]PlanJSON, 0, len(plans))
	for _, p := range plans {
		out = append(out, p.JSON())
	}
	body := map[string]any{"plans": out}
	switch training, err := s.store.Queries.LatestTrainingPlan(r.Context(), user.ID); {
	case err == nil:
		body["training"] = trainingJSONOf(training)
	case !errors.Is(err, pgx.ErrNoRows):
		httpx.Fail(w, s.log, "read training plan failed", err, "Your plan could not be loaded.", "user", store.UUIDString(user.ID))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, body)
}

// Plan is one row with the workout it names, for the API and for MCP.
type Plan struct {
	Row db.ListPersonalPlansRow
}

func (p Plan) JSON() PlanJSON {
	out := PlanJSON{
		ID: store.UUIDString(p.Row.ID), Day: p.Row.Day.Time.Format(dayLayout),
		WorkoutName: p.Row.WorkoutName, Coach: p.Row.Coach,
	}
	if p.Row.LibraryID != nil {
		out.LibraryID = *p.Row.LibraryID
		if p.Row.LibraryMinutes != nil {
			out.Minutes = int(*p.Row.LibraryMinutes)
		}
	} else {
		out.WorkoutID, out.Minutes = store.UUIDString(p.Row.WorkoutID), minutesOf(string(p.Row.Definition))
	}
	if p.Row.TrainingID.Valid {
		out.TrainingID = store.UUIDString(p.Row.TrainingID)
	}
	return out
}

// minutesOf is a workout's length in whole minutes. A route ride is one road
// step as long as a step may last (MCP's plan_route_ride): there the clock is
// a ceiling, not a length, so it answers 0, as an unreadable workout does.
func minutesOf(definition string) int {
	segments, err := workout.Parse(definition)
	if err != nil || len(segments) == 0 {
		return 0
	}
	last := segments[len(segments)-1]
	if len(segments) == 1 && last.Kind == "road" && last.Seconds >= workout.MaxStepSeconds {
		return 0
	}
	return int(math.Round(float64(last.Start+last.Seconds) / 60))
}

// List is one rider's plans from one day through another.
func List(ctx context.Context, q *db.Queries, user pgtype.UUID, from, to pgtype.Date) ([]Plan, error) {
	rows, err := q.ListPersonalPlans(ctx, db.ListPersonalPlansParams{UserID: user, FromDay: from, ToDay: to})
	if err != nil {
		return nil, fmt.Errorf("list personal plans: %w", err)
	}
	out := make([]Plan, 0, len(rows))
	for _, row := range rows {
		out = append(out, Plan{Row: row})
	}
	return out, nil
}

type createRequest struct {
	WorkoutID string `json:"workoutId"`
	libraryRef
	Day string `json:"day"`
	// An undo puts a day back into the training plan it left.
	TrainingID string `json:"trainingId"`
}

func (s *Service) handleCreate(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	var req createRequest
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	if req.LibraryID != "" {
		s.createFromLibrary(w, r, user, req)
		return
	}
	workoutID, err := store.ParseUUID(req.WorkoutID)
	if err != nil {
		httpx.WriteFieldError(w, http.StatusNotFound, "not_found", "That workout is not on your shelf.", "workoutId")
		return
	}
	day, ok := s.checkDay(w, req.Day)
	if !ok {
		return
	}
	var id pgtype.UUID
	if s.add(w, r, user, 1, func(q *db.Queries) error {
		id, err = q.CreatePersonalPlan(r.Context(), db.CreatePersonalPlanParams{
			UserID: user.ID, Day: day, WorkoutID: workoutID, Coach: tokens.CoachName(r.Context()),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return refusal{http.StatusNotFound, "not_found", "That workout is not on your shelf.", "workoutId"}
		}
		return err
	}) {
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{
			"id": store.UUIDString(id), "day": day.Time.Format(dayLayout), "workoutId": store.UUIDString(workoutID),
		})
	}
}

// refusal is an answer the rider can act on, out of a transaction.
type refusal struct {
	status               int
	code, message, field string
}

func (r refusal) Error() string { return r.message }

// add plans n more days in one transaction, with the rider's row locked and
// the ceiling held. It answers a refusal or a failure itself and says whether
// the days are in.
func (s *Service) add(w http.ResponseWriter, r *http.Request, user db.User, n int, insert func(*db.Queries) error) bool {
	err := pgx.BeginFunc(r.Context(), s.store.Pool, func(tx pgx.Tx) error {
		q := s.store.Queries.WithTx(tx)
		if err := q.LockUser(r.Context(), user.ID); err != nil {
			return fmt.Errorf("lock: %w", err)
		}
		first, _ := s.window()
		held, err := q.CountUpcomingPersonalPlans(r.Context(), db.CountUpcomingPersonalPlansParams{
			UserID: user.ID, Day: pgtype.Date{Time: first, Valid: true},
		})
		if err != nil {
			return fmt.Errorf("count: %w", err)
		}
		if held >= maxUpcoming {
			return refusal{http.StatusTooManyRequests, "rate_limited",
				fmt.Sprintf("You have %d rides planned, the most a plan holds. Remove one to make room.", maxUpcoming), ""}
		}
		if held+int64(n) > maxUpcoming {
			return refusal{http.StatusTooManyRequests, "rate_limited",
				fmt.Sprintf("A plan holds %d rides and you have %d. Remove some to make room for %d more.", maxUpcoming, held, n), ""}
		}
		return insert(q)
	})
	switch {
	case err == nil:
		return true
	case refuse(w, err):
	default:
		httpx.Fail(w, s.log, "plan create failed", err, "The ride could not be planned. Try again.", "user", store.UUIDString(user.ID))
	}
	return false
}

func (s *Service) handleMove(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned ride does not exist.")
		return
	}
	var req struct {
		Day string `json:"day"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	day, ok := s.checkDay(w, req.Day)
	if !ok {
		return
	}
	fail := func(what string, err error) {
		httpx.Fail(w, s.log, what, err, "The ride could not be moved. Try again.", "user", store.UUIDString(user.ID))
	}
	// The ceiling holds for a move too: a plan from before yesterday moved
	// into the window is one more upcoming ride. Counted before and after,
	// with the rider's row locked as the create does.
	tx, err := s.store.Pool.Begin(r.Context())
	if err != nil {
		fail("plan move begin failed", err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	q := s.store.Queries.WithTx(tx)
	if err := q.LockUser(r.Context(), user.ID); err != nil {
		fail("plan move lock failed", err)
		return
	}
	first, _ := s.window()
	upcoming := db.CountUpcomingPersonalPlansParams{UserID: user.ID, Day: pgtype.Date{Time: first, Valid: true}}
	before, err := q.CountUpcomingPersonalPlans(r.Context(), upcoming)
	if err != nil {
		fail("plan count failed", err)
		return
	}
	n, err := q.MovePersonalPlan(r.Context(), db.MovePersonalPlanParams{ID: id, UserID: user.ID, Day: day})
	if err != nil {
		fail("plan move failed", err)
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned ride does not exist.")
		return
	}
	after, err := q.CountUpcomingPersonalPlans(r.Context(), upcoming)
	if err != nil {
		fail("plan count failed", err)
		return
	}
	if after > before && after > maxUpcoming {
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited",
			fmt.Sprintf("You have %d rides planned, the most a plan holds. Remove one to make room.", maxUpcoming))
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		fail("plan move commit failed", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Service) handleDelete(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned ride does not exist.")
		return
	}
	n, err := s.store.Queries.DeletePersonalPlan(r.Context(), db.DeletePersonalPlanParams{ID: id, UserID: user.ID})
	if err != nil {
		httpx.Fail(w, s.log, "plan delete failed", err, "The ride could not be unplanned. Try again.", "user", store.UUIDString(user.ID))
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned ride does not exist.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
