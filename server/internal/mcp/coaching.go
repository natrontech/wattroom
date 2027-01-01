package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/workout"
)

// The coach's shelf, plan and crew-session tools (docs/spec/coach.md). Every
// write runs the app's own handler as the rider through viaAPI; a read goes
// to the store. A workout on a road reaches the coach as `Route ride` with
// its route's km and climbing, never its name, id or shape.

// decode reads a tool's arguments strictly: an unknown field is a mistake
// the model can correct, not something to ignore.
func decode(args json.RawMessage, into any, usage string) error {
	dec := json.NewDecoder(bytes.NewReader(args))
	dec.DisallowUnknownFields()
	if err := dec.Decode(into); err != nil {
		return errInvalidParams("arguments must be an object with " + usage)
	}
	return nil
}

// idArg is an id that goes into a path on the app's own mux: a uuid or a
// refusal naming where the id comes from.
func idArg(raw, refusal string) (pgtype.UUID, error) {
	id, err := store.ParseUUID(raw)
	if err != nil {
		return pgtype.UUID{}, errInvalidParams(refusal)
	}
	return id, nil
}

// roadOf is the route a workout rides, "" for none.
func roadOf(definition []byte) string {
	var d struct {
		Road *struct {
			RouteID string `json:"routeId"`
		} `json:"road"`
	}
	if json.Unmarshal(definition, &d) != nil || d.Road == nil {
		return ""
	}
	return d.Road.RouteID
}

func minutesOf(definition []byte) *int {
	segments, err := workout.Parse(string(definition))
	if err != nil {
		return nil
	}
	seconds := 0
	for _, seg := range segments {
		seconds += seg.Seconds
	}
	minutes := int(math.Round(float64(seconds) / 60))
	return &minutes
}

func kmOf(lengthM int32) *float64 {
	km := math.Round(float64(lengthM)/100) / 10
	return &km
}

// shelfWorkout is one shelf workout as a coach reads it.
type shelfWorkout struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Minutes *int     `json:"minutes,omitempty"`
	SavedAt string   `json:"savedAt"`
	Coach   *string  `json:"coach,omitempty"`
	Km      *float64 `json:"km,omitempty"`
	GainM   *int32   `json:"gainM,omitempty"`
}

// routesOf is the rider's own routes by id, read only when a workout rides one.
func (s *Service) routesOf(ctx context.Context, user db.User) (map[string]db.ListOwnerRoutesRow, error) {
	rows, err := s.store.Queries.ListOwnerRoutes(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	out := make(map[string]db.ListOwnerRoutesRow, len(rows))
	for _, r := range rows {
		out[store.UUIDString(r.ID)] = r
	}
	return out, nil
}

// shelfEntry reads one workout. One on a road is `Route ride` and its
// route's numbers; routes is nil until a road workout needs it.
func (s *Service) shelfEntry(ctx context.Context, user db.User, row db.Workout, routes *map[string]db.ListOwnerRoutesRow) (shelfWorkout, error) {
	out := shelfWorkout{
		ID: store.UUIDString(row.ID), Name: row.Name, SavedAt: row.CreatedAt.Time.Format(time.RFC3339), Coach: row.Coach,
	}
	if !workout.OnRoad(string(row.Definition)) {
		out.Minutes = minutesOf(row.Definition)
		return out, nil
	}
	out.Name = "Route ride"
	if *routes == nil {
		found, err := s.routesOf(ctx, user)
		if err != nil {
			return out, err
		}
		*routes = found
	}
	if r, ok := (*routes)[roadOf(row.Definition)]; ok {
		out.Km, out.GainM = kmOf(r.LengthM), &r.GainM
	}
	return out, nil
}

// listWorkouts is list_workouts: the whole shelf, newest first. The shelf
// holds 200, so one read answers it; an account from before the ceiling
// hears `more`.
func (s *Service) listWorkouts(ctx context.Context, user db.User, _ json.RawMessage) (any, error) {
	const ceiling = 200
	rows, err := s.store.Queries.ListUserWorkouts(ctx, db.ListUserWorkoutsParams{OwnerID: user.ID, Limit: ceiling})
	if err != nil {
		return nil, err
	}
	var routes map[string]db.ListOwnerRoutesRow
	out := make([]shelfWorkout, 0, len(rows))
	for _, row := range rows {
		entry, err := s.shelfEntry(ctx, user, row, &routes)
		if err != nil {
			return nil, err
		}
		out = append(out, entry)
	}
	return map[string]any{"workouts": out, "more": len(rows) == ceiling, "max": ceiling}, nil
}

// ownWorkout is one of the rider's shelf workouts, or a refusal.
func (s *Service) ownWorkout(ctx context.Context, user db.User, raw string) (db.Workout, error) {
	id, err := idArg(raw, "workoutId must be a workout id from list_workouts or create_workout")
	if err != nil {
		return db.Workout{}, err
	}
	row, err := s.store.Queries.GetOwnWorkout(ctx, db.GetOwnWorkoutParams{ID: id, OwnerID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, errInvalidParams("That workout is not on the rider's shelf. list_workouts names them.")
	}
	return row, err
}

func (s *Service) getWorkout(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		WorkoutID string `json:"workoutId"`
	}
	if err := decode(args, &in, "workoutId"); err != nil {
		return nil, err
	}
	row, err := s.ownWorkout(ctx, user, in.WorkoutID)
	if err != nil {
		return nil, err
	}
	var routes map[string]db.ListOwnerRoutesRow
	entry, err := s.shelfEntry(ctx, user, row, &routes)
	if err != nil {
		return nil, err
	}
	out := map[string]any{"id": entry.ID, "name": entry.Name, "savedAt": entry.SavedAt}
	if entry.Coach != nil {
		out["coach"] = *entry.Coach
	}
	if workout.OnRoad(string(row.Definition)) {
		// A road's workout names the road: its numbers stand for it, and none
		// do once the route is deleted.
		if entry.Km != nil {
			out["km"], out["gainM"] = entry.Km, entry.GainM
		}
		return out, nil
	}
	out["minutes"], out["workout"] = entry.Minutes, json.RawMessage(row.Definition)
	return out, nil
}

func (s *Service) updateWorkout(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		WorkoutID string          `json:"workoutId"`
		Workout   json.RawMessage `json:"workout"`
	}
	name, err := planArgs(args, &in, &in.Workout, "workoutId and workout")
	if err != nil {
		return nil, err
	}
	row, err := s.ownWorkout(ctx, user, in.WorkoutID)
	if err != nil {
		return nil, err
	}
	if workout.OnRoad(string(row.Definition)) {
		return nil, errInvalidParams("A route ride is changed in WattRoom. Plan another with plan_route_ride.")
	}
	id := store.UUIDString(row.ID)
	if _, err := s.viaAPI(ctx, user, http.MethodPut, "/api/workouts/"+id, map[string]any{"workout": in.Workout}); err != nil {
		return nil, err
	}
	// What it was, so a change the rider did not want is one more call.
	return map[string]any{"id": id, "name": name, "previous": json.RawMessage(row.Definition)}, nil
}

func (s *Service) deleteWorkout(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		WorkoutID string `json:"workoutId"`
	}
	if err := decode(args, &in, "workoutId"); err != nil {
		return nil, err
	}
	row, err := s.ownWorkout(ctx, user, in.WorkoutID)
	if err != nil {
		return nil, err
	}
	id := store.UUIDString(row.ID)
	plan, err := s.ownPlan(ctx, user)
	if err != nil {
		return nil, err
	}
	unplanned := []string{}
	for _, p := range plan {
		if p.WorkoutID == id {
			unplanned = append(unplanned, p.Day)
		}
	}
	if _, err := s.viaAPI(ctx, user, http.MethodDelete, "/api/workouts/"+id, nil); err != nil {
		return nil, err
	}
	// Enough to put it back: create_workout with `workout`, then plan_block
	// on the days it left. A route ride is planned again with plan_route_ride.
	out := map[string]any{"deleted": row.Name, "unplannedDays": unplanned}
	if workout.OnRoad(string(row.Definition)) {
		out["deleted"] = "Route ride"
	} else {
		out["workout"] = json.RawMessage(row.Definition)
	}
	return out, nil
}

// plannedDay is one day of the rider's plan, or a refusal.
func (s *Service) plannedDay(ctx context.Context, user db.User, raw string) (pgtype.UUID, db.GetPersonalPlanRow, error) {
	id, err := idArg(raw, "planId must be a planned day's id from get_schedule")
	if err != nil {
		return id, db.GetPersonalPlanRow{}, err
	}
	row, err := s.store.Queries.GetPersonalPlan(ctx, db.GetPersonalPlanParams{ID: id, UserID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		err = errInvalidParams("That planned ride does not exist. get_schedule lists the plan.")
	}
	return id, row, err
}

func (s *Service) movePlanned(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		PlanID string `json:"planId"`
		Day    string `json:"day"`
	}
	if err := decode(args, &in, "planId and day"); err != nil {
		return nil, err
	}
	id, row, err := s.plannedDay(ctx, user, in.PlanID)
	if err != nil {
		return nil, err
	}
	if _, err := s.viaAPI(ctx, user, http.MethodPut, "/api/plan/"+store.UUIDString(id), map[string]any{"day": in.Day}); err != nil {
		return nil, err
	}
	return map[string]any{"id": store.UUIDString(id), "day": in.Day, "was": row.Day.Time.Format(time.DateOnly)}, nil
}

func (s *Service) unplan(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		PlanID string `json:"planId"`
	}
	if err := decode(args, &in, "planId"); err != nil {
		return nil, err
	}
	id, row, err := s.plannedDay(ctx, user, in.PlanID)
	if err != nil {
		return nil, err
	}
	if _, err := s.viaAPI(ctx, user, http.MethodDelete, "/api/plan/"+store.UUIDString(id), nil); err != nil {
		return nil, err
	}
	// plan_workout with the day and the workoutId puts it back. One of
	// WattRoom's library has a name alone: the rider plans it again.
	out := map[string]any{"day": row.Day.Time.Format(time.DateOnly)}
	if row.WorkoutID.Valid {
		out["workoutId"] = store.UUIDString(row.WorkoutID)
	} else {
		out["workoutName"] = row.LibraryName
	}
	return map[string]any{"unplanned": out}, nil
}

// planBlock is plan_block: many days in one call, all or none. A refusal
// halfway unplans what this call planned, so the plan is never half a block.
func (s *Service) planBlock(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		Plans []struct {
			WorkoutID string `json:"workoutId"`
			Day       string `json:"day"`
		} `json:"plans"`
	}
	if err := decode(args, &in, "plans, a list of {workoutId, day}"); err != nil {
		return nil, err
	}
	if len(in.Plans) == 0 || len(in.Plans) > 100 {
		return nil, errInvalidParams("plans holds 1-100 days, the most a plan holds")
	}
	planned := make([]map[string]any, 0, len(in.Plans))
	for i, p := range in.Plans {
		out, err := s.viaAPI(ctx, user, http.MethodPost, "/api/plan", map[string]any{"workoutId": p.WorkoutID, "day": p.Day})
		if err != nil {
			s.undoPlans(ctx, user, planned)
			var refused errInvalidParams
			if errors.As(err, &refused) {
				return nil, errInvalidParams(fmt.Sprintf("plans[%d] (%s): %s Nothing was planned.", i, p.Day, refused))
			}
			return nil, err
		}
		planned = append(planned, map[string]any{"id": out["id"], "day": out["day"], "workoutId": out["workoutId"]})
	}
	return map[string]any{"planned": planned}, nil
}

func (s *Service) undoPlans(ctx context.Context, user db.User, planned []map[string]any) {
	ctx, cancel := undoing(ctx)
	defer cancel()
	for _, p := range planned {
		id, _ := p["id"].(string)
		if _, err := s.viaAPI(ctx, user, http.MethodDelete, "/api/plan/"+id, nil); err != nil {
			s.log.Warn("mcp plan_block rollback failed", "user", store.UUIDString(user.ID), "plan", id, "err", err)
		}
	}
}

// undoing is a context to take a half-done write back in: it outlives the
// call's own, whose end may be why the write stopped halfway.
func undoing(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), callTimeout)
}

// apart is how far two amounts differ, as a share of the larger: 0 alike,
// 1 nothing in common. It needs no unit and no scale.
func apart(a, b float64) float64 {
	larger := math.Max(a, b)
	if larger <= 0 {
		return 0
	}
	return math.Abs(a-b) / larger
}

// planRouteRide is plan_route_ride: the coach asks for a distance and a
// climb, the server picks the rider's closest route, puts its road on the
// shelf (once per route) and plans it. The coach hears the numbers alone.
func (s *Service) planRouteRide(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		Day   string   `json:"day"`
		Km    float64  `json:"km"`
		GainM *float64 `json:"gainM"`
	}
	if err := decode(args, &in, "day, km and an optional gainM"); err != nil {
		return nil, err
	}
	if in.Km <= 0 || in.Km > protocol.MaxRouteMeters/1000 || in.GainM != nil && *in.GainM < 0 {
		return nil, errInvalidParams(fmt.Sprintf("km is above 0 and at most %d, the longest road; gainM is 0 or more", protocol.MaxRouteMeters/1000))
	}
	routes, err := s.store.Queries.ListOwnerRoutes(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	if len(routes) == 0 {
		return nil, errInvalidParams("The rider has no routes yet. They add one in WattRoom under Workouts, Routes.")
	}
	best, bestScore := routes[0], math.Inf(1)
	for _, r := range routes {
		score := apart(float64(r.LengthM)/1000, in.Km)
		if in.GainM != nil {
			score += apart(float64(r.GainM), *in.GainM)
		}
		if score < bestScore {
			best, bestScore = r, score
		}
	}
	routeID := store.UUIDString(best.ID)
	workoutID, err := s.store.Queries.OpenRoadWorkout(ctx, db.OpenRoadWorkoutParams{OwnerID: user.ID, RouteID: routeID})
	saved := false
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		// The road at its own grade from its start, as Ride on a route with no
		// workout on it rides, for the longest step a shelf workout holds.
		// Its name is the rider's own, on their shelf.
		name := best.Name
		if name == "" {
			name = best.GenName
		}
		if r := []rune(name); len(r) > protocol.MaxWorkoutNameChars {
			name = string(r[:protocol.MaxWorkoutNameChars])
		}
		out, err := s.viaAPI(ctx, user, http.MethodPost, "/api/workouts", map[string]any{"workout": map[string]any{
			"name":  name,
			"road":  map[string]any{"routeId": routeID, "fromM": 0, "toM": best.LengthM},
			"steps": []any{map[string]any{"type": "road", "seconds": workout.MaxStepSeconds}},
		}})
		if err != nil {
			return nil, err
		}
		id, _ := out["id"].(string)
		if workoutID, err = store.ParseUUID(id); err != nil {
			return nil, err
		}
		saved = true
	case err != nil:
		return nil, err
	}
	out, err := s.viaAPI(ctx, user, http.MethodPost, "/api/plan", map[string]any{"workoutId": store.UUIDString(workoutID), "day": in.Day})
	if err != nil {
		if saved {
			s.dropWorkout(ctx, user, store.UUIDString(workoutID))
		}
		return nil, err
	}
	return map[string]any{
		"id": out["id"], "day": out["day"], "workoutId": out["workoutId"],
		"workout": "Route ride", "km": kmOf(best.LengthM), "gainM": best.GainM,
	}, nil
}

// dropWorkout takes a workout this call saved off the shelf again.
func (s *Service) dropWorkout(ctx context.Context, user db.User, id string) {
	ctx, cancel := undoing(ctx)
	defer cancel()
	if _, err := s.viaAPI(ctx, user, http.MethodDelete, "/api/workouts/"+id, nil); err != nil {
		s.log.Warn("mcp plan_route_ride rollback failed", "user", store.UUIDString(user.ID), "workout", id, "err", err)
	}
}

// ownSession is a crew session the rider planned. Jan's rule for a coach:
// it moves and cancels the rider's own sessions, never someone else's, even
// where the rider administers the crew.
func (s *Service) ownSession(ctx context.Context, user db.User, crewRaw, sessionRaw string) (crew pgtype.UUID, plan db.GetCrewPlanRow, err error) {
	if crew, err = idArg(crewRaw, "crewId must be a crew id from get_schedule"); err != nil {
		return
	}
	id, err := idArg(sessionRaw, "sessionId must be a session id from get_schedule")
	if err != nil {
		return
	}
	plan, err = s.store.Queries.GetCrewPlan(ctx, db.GetCrewPlanParams{ID: id, CrewID: crew, Viewer: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		err = errInvalidParams("That session does not exist. get_schedule lists them with their crewId.")
		return
	}
	if err == nil && plan.CreatedBy != user.ID {
		err = errInvalidParams("The rider did not plan this session, so it stays as it is. Whoever planned it changes it in WattRoom.")
	}
	return
}

func (s *Service) moveSession(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		CrewID    string `json:"crewId"`
		SessionID string `json:"sessionId"`
		StartsAt  string `json:"startsAt"`
	}
	if err := decode(args, &in, "crewId, sessionId and startsAt"); err != nil {
		return nil, err
	}
	if _, err := time.Parse(time.RFC3339, in.StartsAt); err != nil {
		return nil, errInvalidParams("startsAt must be an RFC 3339 time with an offset, e.g. 2026-11-10T18:30:00+01:00")
	}
	crew, plan, err := s.ownSession(ctx, user, in.CrewID, in.SessionID)
	if err != nil {
		return nil, err
	}
	path := "/api/crews/" + store.UUIDString(crew) + "/schedule/" + store.UUIDString(plan.ID)
	if _, err := s.viaAPI(ctx, user, http.MethodPatch, path, map[string]any{"startsAt": in.StartsAt}); err != nil {
		return nil, err
	}
	return map[string]any{"id": store.UUIDString(plan.ID), "startsAt": in.StartsAt,
		"was": plan.StartsAt.Time.Format(time.RFC3339)}, nil
}

func (s *Service) cancelSession(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		CrewID    string `json:"crewId"`
		SessionID string `json:"sessionId"`
	}
	if err := decode(args, &in, "crewId and sessionId"); err != nil {
		return nil, err
	}
	crew, plan, err := s.ownSession(ctx, user, in.CrewID, in.SessionID)
	if err != nil {
		return nil, err
	}
	path := "/api/crews/" + store.UUIDString(crew) + "/schedule/" + store.UUIDString(plan.ID)
	if _, err := s.viaAPI(ctx, user, http.MethodDelete, path, nil); err != nil {
		return nil, err
	}
	name := plan.WorkoutName
	if workout.OnRoad(string(plan.WorkoutJson)) {
		name = "Route ride"
	}
	return map[string]any{"cancelled": store.UUIDString(plan.ID), "workout": name,
		"startsAt": plan.StartsAt.Time.Format(time.RFC3339)}, nil
}
