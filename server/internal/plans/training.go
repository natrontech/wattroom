package plans

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// A training plan (docs/spec/workouts.md "Training plans") is WattRoom's own
// and lives in the web client, as the library does: the server keeps which
// one a rider follows, its days, and the FTP it started at.

// maxMinutes is the longest a library workout may say it is, a day.
const maxMinutes = 24 * 60

// slug is how the client names a library workout and a training plan.
var slug = regexp.MustCompile(`^[a-z0-9-]{1,64}$`)

// libraryRef is one of WattRoom's library workouts as the client knows it.
type libraryRef struct {
	LibraryID string `json:"libraryId"`
	Name      string `json:"name"`
	Minutes   int32  `json:"minutes"`
}

func (l *libraryRef) check() error {
	l.Name = strings.TrimSpace(l.Name)
	switch {
	case !slug.MatchString(l.LibraryID):
		return refusal{http.StatusBadRequest, "validation_error", "That is not a library workout.", "libraryId"}
	case l.Name == "" || utf8.RuneCountInString(l.Name) > protocol.MaxWorkoutNameChars:
		return refusal{http.StatusBadRequest, "validation_error",
			fmt.Sprintf("A workout name has to be 1-%d characters.", protocol.MaxWorkoutNameChars), "name"}
	case l.Minutes < 1 || l.Minutes > maxMinutes:
		return refusal{http.StatusBadRequest, "validation_error",
			fmt.Sprintf("A workout is 1-%d minutes long.", maxMinutes), "minutes"}
	}
	return nil
}

// refuse answers a refusal and says whether err was one.
func refuse(w http.ResponseWriter, err error) bool {
	var refused refusal
	if !errors.As(err, &refused) {
		return false
	}
	httpx.WriteFieldError(w, refused.status, refused.code, refused.message, refused.field)
	return true
}

func (s *Service) createFromLibrary(w http.ResponseWriter, r *http.Request, user db.User, req createRequest) {
	if refuse(w, req.check()) {
		return
	}
	day, ok := s.checkDay(w, req.Day)
	if !ok {
		return
	}
	// One that cannot be read names no plan: the day is planned by itself.
	training, _ := store.ParseUUID(req.TrainingID)
	var id pgtype.UUID
	if s.add(w, r, user, 1, func(q *db.Queries) (err error) {
		id, err = q.CreateLibraryPlan(r.Context(), db.CreateLibraryPlanParams{
			UserID: user.ID, Day: day, LibraryID: req.LibraryID, LibraryName: req.Name,
			LibraryMinutes: req.Minutes, TrainingID: training,
		})
		return err
	}) {
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{
			"id": store.UUIDString(id), "day": day.Time.Format(dayLayout), "libraryId": req.LibraryID,
		})
	}
}

// trainingJSON is the plan a rider follows, or followed last.
type trainingJSON struct {
	ID       string `json:"id"`
	Plan     string `json:"plan"`
	StartDay string `json:"startDay"`
	EndDay   string `json:"endDay"`
	// The rider's FTP the day they started it.
	Ftp int32 `json:"ftp"`
}

func trainingJSONOf(row db.LatestTrainingPlanRow) trainingJSON {
	return trainingJSON{
		ID: store.UUIDString(row.ID), Plan: row.Plan, Ftp: row.FtpWatts,
		StartDay: row.StartDay.Time.Format(dayLayout), EndDay: row.EndDay.Time.Format(dayLayout),
	}
}

type followRequest struct {
	Plan     string `json:"plan"`
	StartDay string `json:"startDay"`
	EndDay   string `json:"endDay"`
	Rides    []struct {
		libraryRef
		Day string `json:"day"`
	} `json:"rides"`
}

// handleFollow starts a training plan: the plan and every day of it, or none.
func (s *Service) handleFollow(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	var req followRequest
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	if !slug.MatchString(req.Plan) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", "That is not a training plan.", "plan")
		return
	}
	start, ok := s.checkDay(w, req.StartDay)
	if !ok {
		return
	}
	end, ok := s.checkDay(w, req.EndDay)
	if !ok {
		return
	}
	if len(req.Rides) == 0 || len(req.Rides) > maxUpcoming {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			fmt.Sprintf("A training plan has 1-%d rides.", maxUpcoming), "rides")
		return
	}
	rides := make([]db.CreateLibraryPlanParams, 0, len(req.Rides))
	for _, ride := range req.Rides {
		if refuse(w, ride.check()) {
			return
		}
		day, ok := parseDay(ride.Day)
		if !ok || day.Time.Before(start.Time) || day.Time.After(end.Time) {
			httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
				"Every ride of a plan is on a day between its first and its last.", "rides")
			return
		}
		rides = append(rides, db.CreateLibraryPlanParams{
			UserID: user.ID, Day: day, LibraryID: ride.LibraryID, LibraryName: ride.Name, LibraryMinutes: ride.Minutes,
		})
	}
	var id pgtype.UUID
	if s.add(w, r, user, len(rides), func(q *db.Queries) (err error) {
		id, err = q.CreateTrainingPlan(r.Context(), db.CreateTrainingPlanParams{
			UserID: user.ID, Plan: req.Plan, StartDay: start, EndDay: end, FtpWatts: int32(user.FtpWatts),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return refusal{http.StatusConflict, "conflict", "You already follow a plan. Stop it first, then start this one.", ""}
		}
		if err != nil {
			return fmt.Errorf("training plan: %w", err)
		}
		for _, ride := range rides {
			ride.TrainingID = id
			if _, err := q.CreateLibraryPlan(r.Context(), ride); err != nil {
				return fmt.Errorf("training ride: %w", err)
			}
		}
		return nil
	}) {
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": store.UUIDString(id)})
	}
}

// handleStop ends a training plan: its days from `from`, the rider's today,
// are unplanned. The ones before it stay, as days of their own.
func (s *Service) handleStop(w http.ResponseWriter, r *http.Request) {
	user, ok := s.users.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	from, ok := parseDay(r.URL.Query().Get("from"))
	if !ok {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error", "A day is a date like 2026-11-19.", "from")
		return
	}
	gone := refusal{http.StatusNotFound, "not_found", "You no longer follow that plan.", ""}
	id, err := store.ParseUUID(r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, gone.status, gone.code, gone.message)
		return
	}
	err = pgx.BeginFunc(r.Context(), s.store.Pool, func(tx pgx.Tx) error {
		q := s.store.Queries.WithTx(tx)
		if err := q.DeleteTrainingRidesFrom(r.Context(), db.DeleteTrainingRidesFromParams{
			UserID: user.ID, TrainingID: id, FromDay: from,
		}); err != nil {
			return fmt.Errorf("rides: %w", err)
		}
		n, err := q.DeleteTrainingPlan(r.Context(), db.DeleteTrainingPlanParams{ID: id, UserID: user.ID})
		if err == nil && n == 0 {
			return gone
		}
		return err
	})
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case refuse(w, err):
	default:
		httpx.Fail(w, s.log, "training plan stop failed", err, "The plan could not be stopped. Try again.", "user", store.UUIDString(user.ID))
	}
}
