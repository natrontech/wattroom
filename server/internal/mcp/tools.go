package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/crews"
	"github.com/natrontech/wattroom/server/internal/keyset"
	"github.com/natrontech/wattroom/server/internal/plans"
	"github.com/natrontech/wattroom/server/internal/progression"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/tokens"
	"github.com/natrontech/wattroom/server/internal/workout"
)

// tool is one entry of tools/list and what tools/call runs for it.
type tool struct {
	Name        string         `json:"name"`
	Title       string         `json:"title"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	Annotations annotations    `json:"annotations"`
	// A write is listed and callable for a connection the rider let plan.
	write bool
	run   func(s *Service, ctx context.Context, user db.User, args json.RawMessage) (any, error)
}

// annotations are hints a client shows its user and decides approvals by.
// Every one is set: an absent destructiveHint reads as true.
type annotations struct {
	ReadOnly    bool `json:"readOnlyHint"`
	Destructive bool `json:"destructiveHint"`
	Idempotent  bool `json:"idempotentHint"`
	OpenWorld   bool `json:"openWorldHint"`
}

var (
	read = annotations{ReadOnly: true, Idempotent: true}
	// adds saves something new; the rider removes it in WattRoom.
	adds = annotations{}
	// changes edits or removes what is there; its answer says how to put it back.
	changes = annotations{Destructive: true, Idempotent: true}
)

var (
	workoutID = map[string]any{"type": "string", "description": "A shelf workout id from list_workouts or create_workout."}
	planID    = map[string]any{"type": "string", "description": "A planned day's id from get_schedule's plan."}
	day       = map[string]any{"type": "string", "format": "date", "description": "The rider's calendar date, YYYY-MM-DD."}
	crewID    = map[string]any{"type": "string", "description": "A crew id from get_schedule."}
	sessionID = map[string]any{"type": "string", "description": "A session id from get_schedule's sessions."}
	startsAt  = map[string]any{"type": "string", "format": "date-time",
		"description": "When it starts: RFC 3339 with an offset, e.g. 2026-11-10T18:30:00+01:00."}
)

func object(properties map[string]any, required ...string) map[string]any {
	schema := map[string]any{"type": "object", "properties": properties, "additionalProperties": false}
	if len(required) > 0 {
		schema["required"] = required
	}
	return schema
}

// tools is the surface, reads first: tools/list answers it in this order.
var tools = []tool{
	{
		Name:  "get_progression",
		Title: "Training analysis",
		Description: "The rider's training analysis from their WattRoom rides: FTP and its trend ride by ride, " +
			"20-minute best, power-curve bests (30 days, 90 days, all time), category and W/kg, training load " +
			"(fitness, fatigue, form and its zone) and today's suggested workout. Read this before planning.",
		InputSchema: object(map[string]any{}),
		Annotations: read,
		run: func(s *Service, ctx context.Context, user db.User, _ json.RawMessage) (any, error) {
			return progression.Summary(ctx, s.store.Queries, user)
		},
	},
	{
		Name:  "list_rides",
		Title: "Rides",
		Description: "The rider's rides, newest first: workout, date, duration, average watts, kJ, execution " +
			"score, the FTP it was ridden at, and `inSession` for a ride in a crew session. A ride on an outdoor " +
			"route reads `Route ride` with that route's `km` and `gainM`. Answers `more` when older rides " +
			"remain, with `nextBefore` and `nextBeforeId` to pass back for the next page.",
		InputSchema: object(map[string]any{
			"limit": map[string]any{"type": "integer", "minimum": 1, "maximum": 200,
				"description": "How many rides, 1-200. Default 30."},
			// Declared, because a hidden parameter is one no model can
			// use: `before` was read here and named nowhere (#2064), so
			// nothing ever paged past the first answer.
			"before":   map[string]any{"type": "string", "description": "nextBefore from the previous page. Send with beforeId."},
			"beforeId": map[string]any{"type": "string", "description": "nextBeforeId from the previous page. Send with before."},
		}),
		Annotations: read,
		run:         (*Service).listRides,
	},
	{
		Name:  "get_schedule",
		Title: "Plan and crew sessions",
		Description: "What is planned: `plan`, the rider's own planned days from yesterday on (`id`, `day`, " +
			"`workoutId`, `workoutName`, its `minutes` unless it is a `Route ride`, `coach` when a coach planned it; " +
			"`libraryId` in place of `workoutId` on a WattRoom library workout, and `trainingId` on a day of the " +
			"training plan the rider follows, so plan around those); the rider's crews (`id`, `name`); and `sessions`, every crew session from " +
			"now on, soonest first (workout, `startsAt`, crew, voice channel, how many said they are in, `mine` " +
			"when the rider planned it). A " +
			"session on a route reads `Route ride` with its `km` and `gainM`.",
		InputSchema: object(map[string]any{}),
		Annotations: read,
		run: func(s *Service, ctx context.Context, user db.User, _ json.RawMessage) (any, error) {
			return s.schedule(ctx, user)
		},
	},
	{
		Name:  "list_workouts",
		Title: "Workout shelf",
		Description: "The rider's own workouts, newest first: `id`, `name`, `minutes`, when it was saved, and " +
			"`coach` when a coach saved it. A route ride reads `Route ride` with its `km` and `gainM`. Read this " +
			"before creating a workout: plan one the rider already has. The shelf holds 200.",
		InputSchema: object(map[string]any{}),
		Annotations: read,
		run:         (*Service).listWorkouts,
	},
	{
		Name:  "get_workout",
		Title: "One workout",
		Description: "One shelf workout with its steps (`workout`, the JSON create_workout takes), to read " +
			"before changing it. A route ride answers its `km` and `gainM` and no steps.",
		InputSchema: object(map[string]any{"workoutId": workoutID}, "workoutId"),
		Annotations: read,
		run:         (*Service).getWorkout,
	},
	{
		Name:  "create_workout",
		Title: "Save a workout",
		Description: "Saves a structured workout to the rider's shelf in WattRoom, where they ride it solo, plan " +
			"it on a day with plan_workout, or pick it for a crew session. Answers its `id` and `name`. The shelf " +
			"holds 200.",
		InputSchema: object(map[string]any{"workout": workoutSchema}, "workout"),
		Annotations: adds,
		write:       true,
		run:         (*Service).createWorkout,
	},
	{
		Name:  "update_workout",
		Title: "Change a workout",
		Description: "Replaces a shelf workout's name and steps; its planned days keep it. Answers `previous`, " +
			"the workout as it was, so update_workout with it undoes the change. A route ride is changed in WattRoom.",
		InputSchema: object(map[string]any{"workoutId": workoutID, "workout": workoutSchema}, "workoutId", "workout"),
		Annotations: changes,
		write:       true,
		run:         (*Service).updateWorkout,
	},
	{
		Name:  "delete_workout",
		Title: "Delete a workout",
		Description: "Deletes a shelf workout and unplans every day it was on. Answers its `workout` and " +
			"`unplannedDays`: create_workout and plan_block with them put it back. Only when the rider asks.",
		InputSchema: object(map[string]any{"workoutId": workoutID}, "workoutId"),
		Annotations: changes,
		write:       true,
		run:         (*Service).deleteWorkout,
	},
	{
		Name:  "plan_workout",
		Title: "Plan a workout on a day",
		Description: "Puts a shelf workout on a day of the rider's own plan: seen by the rider alone, mailed to " +
			"nobody, offered on WattRoom's Home that day. Use it to lay out a training week. `workoutId` comes " +
			"from create_workout. Today to three months out, 100 planned days at most. Answers the plan's `id`.",
		InputSchema: object(map[string]any{
			"workoutId": workoutID,
			"day":       day,
		}, "workoutId", "day"),
		Annotations: adds,
		write:       true,
		run:         (*Service).planWorkout,
	},
	{
		Name:  "plan_block",
		Title: "Plan a training block",
		Description: "Plans many days at once, one shelf workout each: a week or a multi-week block. All or " +
			"nothing: if one day is refused, none is planned and the answer says which and why. Same bounds as " +
			"plan_workout. Answers each day's plan `id`.",
		InputSchema: object(map[string]any{
			"plans": map[string]any{"type": "array", "minItems": 1, "maxItems": 100,
				"items": object(map[string]any{"workoutId": workoutID, "day": day}, "workoutId", "day")},
		}, "plans"),
		Annotations: adds,
		write:       true,
		run:         (*Service).planBlock,
	},
	{
		Name:  "plan_route_ride",
		Title: "Plan a route ride",
		Description: "Plans an outdoor route on a day: say how far and how much climbing, and WattRoom picks " +
			"the closest of the rider's own routes and plans it, ridden at the road's grade. You never see which " +
			"route: the answer reads `Route ride` with its `km` and `gainM`. Refused when the rider has no routes.",
		InputSchema: object(map[string]any{
			"day":   day,
			"km":    map[string]any{"type": "number", "exclusiveMinimum": 0, "maximum": 200, "description": "How far, in km."},
			"gainM": map[string]any{"type": "number", "minimum": 0, "description": "How much climbing, in metres. Leave out for any."},
		}, "day", "km"),
		Annotations: adds,
		write:       true,
		run:         (*Service).planRouteRide,
	},
	{
		Name:        "move_planned_workout",
		Title:       "Move a planned day",
		Description: "Moves a planned workout to another day of the rider's plan. Answers the new `day` and `was`, the day it had.",
		InputSchema: object(map[string]any{"planId": planID, "day": day}, "planId", "day"),
		Annotations: changes,
		write:       true,
		run:         (*Service).movePlanned,
	},
	{
		Name:  "unplan_workout",
		Title: "Unplan a day",
		Description: "Takes a planned workout off its day; the workout stays on the shelf. Answers its `day` " +
			"and `workoutId`, which plan_workout takes to put it back. A WattRoom library workout answers its " +
			"`workoutName` alone: only the rider can plan it again, so ask first.",
		InputSchema: object(map[string]any{"planId": planID}, "planId"),
		Annotations: changes,
		write:       true,
		run:         (*Service).unplan,
	},
	{
		Name:  "schedule_workout",
		Title: "Schedule a crew session",
		Description: "Plans a workout as a session on one of the rider's crews' calendars, in the rider's name, " +
			"from now to three months out. The rider is counted in, and the crew is mailed and sees it on its " +
			"schedule, as when the rider plans it themselves, so only use it when the rider asks to ride with their " +
			"crew. get_schedule names the crews. Answers the session's `id`.",
		InputSchema: object(map[string]any{
			"crewId":    crewID,
			"workout":   workoutSchema,
			"startsAt":  startsAt,
			"channelId": map[string]any{"type": "string", "description": "A voice channel of the crew to ride in. Leave out to name none yet."},
		}, "crewId", "workout", "startsAt"),
		Annotations: adds,
		write:       true,
		run:         (*Service).scheduleWorkout,
	},
	{
		Name:  "move_crew_session",
		Title: "Move a crew session",
		Description: "Moves a crew session the rider planned (`mine` in get_schedule) to another time; the crew " +
			"is mailed and asked again. Someone else's session is refused. Answers `was`, the time it had.",
		InputSchema: object(map[string]any{"crewId": crewID, "sessionId": sessionID, "startsAt": startsAt},
			"crewId", "sessionId", "startsAt"),
		Annotations: changes,
		write:       true,
		run:         (*Service).moveSession,
	},
	{
		Name:  "cancel_crew_session",
		Title: "Cancel a crew session",
		Description: "Cancels a crew session the rider planned (`mine` in get_schedule); the crew is mailed. " +
			"Someone else's session is refused. Only when the rider asks: schedule_workout plans it again.",
		InputSchema: object(map[string]any{"crewId": crewID, "sessionId": sessionID}, "crewId", "sessionId"),
		Annotations: changes,
		write:       true,
		run:         (*Service).cancelSession,
	},
}

// workoutSchema is the workout every planning tool takes: docs/spec/workouts.md's
// JSON, which the editor and the ride both read.
var workoutSchema = map[string]any{
	"type": "object",
	"description": "A WattRoom workout: {\"name\": \"2x20 Sweet Spot\", \"steps\": [...]}. " +
		"Step types: warmup/cooldown/ramp {seconds, from, to}, steady {seconds, target}, " +
		"repeat {times, steps}, sprint {seconds} (an all-out 15 s marker). Targets are fractions " +
		"of FTP (0.9 = 90 %), or `watts` instead of `target`; a steady step may add " +
		"cadenceLow/cadenceHigh (rpm) or hrLow/hrHigh (bpm). No road: the rider picks roads in WattRoom.",
}

func listFor(write bool) []tool {
	out := make([]tool, 0, len(tools))
	for _, t := range tools {
		if !t.write || write {
			out = append(out, t)
		}
	}
	return out
}

func toolNamed(name string) (tool, bool) {
	for _, t := range tools {
		if t.Name == name {
			return t, true
		}
	}
	return tool{}, false
}

// errInvalidParams is a refusal the caller can act on; call answers it as a
// tool error with the sentence, never as an internal error.
type errInvalidParams string

func (e errInvalidParams) Error() string { return string(e) }

func (s *Service) listRides(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	params := db.ListUserRidesParams{UserID: user.ID, Limit: 30}
	if len(args) > 0 && string(args) != "null" {
		var in struct {
			Limit    *int32 `json:"limit"`
			Before   string `json:"before"`
			BeforeID string `json:"beforeId"`
		}
		dec := json.NewDecoder(bytes.NewReader(args))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil {
			return nil, errInvalidParams("arguments must be an object with limit (1-200) and the before/beforeId pair from a previous answer")
		}
		// Out of range used to fall silently back to 30 (#1758): a model that
		// asked for 200 and got 30 concluded the rider has 30 rides.
		if in.Limit != nil {
			if *in.Limit < 1 || *in.Limit > 200 {
				return nil, errInvalidParams("limit must be 1-200")
			}
			params.Limit = *in.Limit
		}
		// One cursor, two halves (#2064). `before` alone reads as a time with
		// no tie-break, which is how the page boundary silently stepped over
		// every ride inside one second. Same parser the HTTP list uses; the
		// sentence comes back unpunctuated, which is this transport's voice.
		cursor, err := keyset.Parse(in.Before, in.BeforeID, "ride")
		if err != nil {
			return nil, errInvalidParams(err.Error())
		}
		cursor.Apply(&params.Before, &params.BeforeID)
	}
	rows, err := s.store.Queries.ListUserRides(ctx, params)
	if err != nil {
		return nil, err
	}
	// The HTTP list's fields (ADR-0017: the tools mirror it), the id included
	// so a follow-up can name a ride, and `more` with the cursor for the
	// next page.
	type ride struct {
		ID                string   `json:"id"`
		Workout           string   `json:"workout"`
		Date              string   `json:"date"`
		Seconds           int      `json:"seconds"`
		AvgWatts          int      `json:"avgWatts"`
		Kj                int      `json:"kj"`
		Execution         float64  `json:"execution"`
		ExecutionScored   bool     `json:"executionScored"`
		Ftp               int      `json:"ftp"`
		Xp                int      `json:"xp"`
		InSession         bool     `json:"inSession"`
		SharedWithFriends bool     `json:"sharedWithFriends"`
		Km                *float64 `json:"km,omitempty"`
		GainM             *int32   `json:"gainM,omitempty"`
	}
	numbers, err := s.routeNumbers(ctx, rows)
	if err != nil {
		return nil, err
	}
	out := make([]ride, 0, len(rows))
	for _, row := range rows {
		r := ride{
			ID: store.UUIDString(row.ID), Workout: row.WorkoutName, Date: row.StartedAt.Time.Format(time.RFC3339),
			Seconds: int(row.Seconds), AvgWatts: int(row.AvgWatts), Kj: int(row.Kj),
			Execution: float64(row.Execution), ExecutionScored: row.ExecutionScored, Ftp: int(row.FtpWatts), Xp: int(row.Xp),
			InSession: row.InSession, SharedWithFriends: row.SharedAt.Valid,
		}
		// A road ride is its road's numbers and nothing else here (#3054,
		// ADR-0063): its workout is named after the route, and a route's name
		// is a place, which never enters an AI context, nor does its id, its
		// shape or the ride's own metres (#3053). One the save never placed
		// is marked on_road alone (#4154).
		if row.DistanceM != nil || row.OnRoad != nil && *row.OnRoad {
			r.Workout = "Route ride"
			if n, ok := numbers[store.UUIDString(row.ID)]; ok {
				km := math.Round(float64(n.LengthM)/100) / 10
				r.Km, r.GainM = &km, &n.GainM
			}
		}
		out = append(out, r)
	}
	payload := map[string]any{"rides": out, "more": len(rows) == int(params.Limit)}
	// The cursor comes from here rather than from the caller re-reading
	// `date`: that field is RFC 3339 to the second where started_at is
	// microseconds, and a cursor rounded down by a fraction of a second
	// steps over every ride inside it (#2064).
	if len(rows) == int(params.Limit) {
		last := rows[len(rows)-1]
		keyset.Next(payload, last.StartedAt, last.ID)
	}
	return payload, nil
}

// planArgs decodes a planning tool's arguments strictly and returns the
// workout's name. A workout that rides a road is refused: an AI never holds a
// route (ADR-0063), and a road workout's answer would carry its road and the
// route's name.
func planArgs(args json.RawMessage, into any, raw *json.RawMessage, usage string) (string, error) {
	if err := decode(args, into, usage); err != nil {
		return "", err
	}
	if len(*raw) == 0 || string(*raw) == "null" {
		return "", errInvalidParams("workout is required")
	}
	if workout.OnRoad(string(*raw)) {
		return "", errInvalidParams("a workout here rides no road: the rider picks a road in WattRoom")
	}
	var named struct {
		Name string `json:"name"`
	}
	_ = json.Unmarshal(*raw, &named)
	return strings.TrimSpace(named.Name), nil
}

func (s *Service) createWorkout(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		Workout json.RawMessage `json:"workout"`
	}
	name, err := planArgs(args, &in, &in.Workout, "workout")
	if err != nil {
		return nil, err
	}
	out, err := s.viaAPI(ctx, user, http.MethodPost, "/api/workouts", map[string]any{"workout": in.Workout})
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": out["id"], "name": name}, nil
}

func (s *Service) scheduleWorkout(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		CrewID    string          `json:"crewId"`
		Workout   json.RawMessage `json:"workout"`
		StartsAt  string          `json:"startsAt"`
		ChannelID string          `json:"channelId"`
	}
	name, err := planArgs(args, &in, &in.Workout, "crewId, workout, startsAt and an optional channelId")
	if err != nil {
		return nil, err
	}
	// The id goes into a path on the app's own mux: a uuid or nothing.
	crew, err := store.ParseUUID(in.CrewID)
	if err != nil {
		return nil, errInvalidParams("crewId must be a crew id from get_schedule")
	}
	if _, err := time.Parse(time.RFC3339, in.StartsAt); err != nil {
		return nil, errInvalidParams("startsAt must be an RFC 3339 time with an offset, e.g. 2026-11-10T18:30:00+01:00")
	}
	out, err := s.viaAPI(ctx, user, http.MethodPost, "/api/crews/"+store.UUIDString(crew)+"/schedule", map[string]any{
		"workoutName": name, "workoutJson": string(in.Workout),
		"startsAt": in.StartsAt, "channelId": in.ChannelID,
	})
	if err != nil {
		return nil, err
	}
	plan := map[string]any{"id": out["id"], "crewId": store.UUIDString(crew),
		"workout": out["workoutName"], "startsAt": out["startsAt"]}
	if channel, ok := out["channelId"]; ok {
		plan["channelId"] = channel
	}
	return plan, nil
}

// planWorkout is plan_workout (#4615): the plan API's own handler, run as
// the rider, so its bounds and its ownership check are the only ones.
func (s *Service) planWorkout(ctx context.Context, user db.User, args json.RawMessage) (any, error) {
	var in struct {
		WorkoutID string `json:"workoutId"`
		Day       string `json:"day"`
	}
	if err := json.Unmarshal(args, &in); err != nil || in.WorkoutID == "" || in.Day == "" {
		return nil, errInvalidParams("plan_workout takes workoutId and day")
	}
	out, err := s.viaAPI(ctx, user, http.MethodPost, "/api/plan", map[string]any{"workoutId": in.WorkoutID, "day": in.Day})
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": out["id"], "day": out["day"], "workoutId": out["workoutId"]}, nil
}

// schedule is get_schedule: the crews a plan can go to, and Home's list of
// what is planned in them, without who planned it or who answered.
func (s *Service) schedule(ctx context.Context, user db.User) (any, error) {
	crewRows, err := s.store.Queries.ListCrewsFor(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	type crewJSON struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	crewsOut := make([]crewJSON, 0, len(crewRows))
	for _, c := range crewRows {
		crewsOut = append(crewsOut, crewJSON{ID: store.UUIDString(c.ID), Name: c.Name})
	}
	rows, err := crews.Upcoming(ctx, s.store.Queries, user.ID)
	if err != nil {
		return nil, err
	}
	var onRoad []pgtype.UUID
	for _, row := range rows {
		if workout.OnRoad(string(row.WorkoutJson)) {
			onRoad = append(onRoad, row.ID)
		}
	}
	numbers := map[pgtype.UUID]db.RouteNumbersOfPlansRow{}
	if len(onRoad) > 0 {
		found, err := s.store.Queries.RouteNumbersOfPlans(ctx, onRoad)
		if err != nil {
			return nil, err
		}
		for _, n := range found {
			numbers[n.ID] = n
		}
	}
	type session struct {
		ID          string   `json:"id"`
		CrewID      string   `json:"crewId"`
		CrewName    string   `json:"crewName"`
		Workout     string   `json:"workout"`
		StartsAt    string   `json:"startsAt"`
		ChannelID   string   `json:"channelId,omitempty"`
		ChannelName string   `json:"channelName,omitempty"`
		Going       int32    `json:"going"`
		Mine        bool     `json:"mine"`
		Km          *float64 `json:"km,omitempty"`
		GainM       *int32   `json:"gainM,omitempty"`
	}
	sessions := make([]session, 0, len(rows))
	for _, row := range rows {
		out := session{
			ID: store.UUIDString(row.ID), CrewID: store.UUIDString(row.CrewID), CrewName: row.CrewName,
			Workout: row.WorkoutName, StartsAt: row.StartsAt.Time.Format(time.RFC3339), Going: row.GoingCount,
			Mine: row.Mine,
		}
		if row.ChannelID.Valid {
			out.ChannelID, out.ChannelName = store.UUIDString(row.ChannelID), row.ChannelName
		}
		// A plan on a road is named after its route, and a route's name is a
		// place: it reaches an AI as its numbers alone, as list_rides' rides do.
		if workout.OnRoad(string(row.WorkoutJson)) {
			out.Workout = "Route ride"
			if n, ok := numbers[row.ID]; ok {
				km := math.Round(float64(n.LengthM)/100) / 10
				out.Km, out.GainM = &km, &n.GainM
			}
		}
		sessions = append(sessions, out)
	}
	plan, err := s.ownPlan(ctx, user)
	if err != nil {
		return nil, err
	}
	return map[string]any{"crews": crewsOut, "sessions": sessions, "plan": plan}, nil
}

// ownPlan is the rider's own planned days from yesterday through three
// months out, the window plan_workout writes into. A workout on a road is
// named `Route ride`: its name is a place.
func (s *Service) ownPlan(ctx context.Context, user db.User) ([]plans.PlanJSON, error) {
	today := time.Now().UTC().Truncate(24 * time.Hour)
	rows, err := plans.List(ctx, s.store.Queries, user.ID,
		pgtype.Date{Time: today.AddDate(0, 0, -1), Valid: true},
		pgtype.Date{Time: today.AddDate(0, 3, 1), Valid: true})
	if err != nil {
		return nil, err
	}
	out := make([]plans.PlanJSON, 0, len(rows))
	for _, p := range rows {
		j := p.JSON()
		if workout.OnRoad(string(p.Row.Definition)) {
			j.WorkoutName, j.Minutes = "Route ride", 0
		}
		out = append(out, j)
	}
	return out, nil
}

// viaAPI serves one request on the app's own mux as the rider (#4207) and
// reads its answer: a refusal comes back as the sentence the app wrote for
// the rider, a failure as an error the caller logs. A nil body sends none.
func (s *Service) viaAPI(ctx context.Context, user db.User, method, path string, body any) (map[string]any, error) {
	var reader io.Reader = http.NoBody
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(tokens.Acting(ctx, user), method, path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	rec := &recorder{header: http.Header{}}
	s.api.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.body.Bytes(), &out)
	switch {
	case rec.code == 0 && ctx.Err() != nil:
		// httpx.Fail answers nobody once the caller is gone: not a success.
		return nil, fmt.Errorf("mcp: %s %s: %w", method, path, ctx.Err())
	case rec.code >= 500:
		return nil, fmt.Errorf("mcp: %s %s answered %d", method, path, rec.code)
	case rec.code >= 400:
		message, _ := out["message"].(string)
		if message == "" {
			message = "WattRoom refused that"
		}
		return nil, errInvalidParams(message)
	}
	return out, nil
}

// recorder is the ResponseWriter viaAPI hands the mux. Its code is 0 until
// something is answered.
type recorder struct {
	header http.Header
	code   int
	body   bytes.Buffer
}

func (r *recorder) Header() http.Header  { return r.header }
func (r *recorder) WriteHeader(code int) { r.code = code }
func (r *recorder) Write(b []byte) (int, error) {
	if r.code == 0 {
		r.code = http.StatusOK
	}
	return r.body.Write(b)
}

// routeNumbers is the route's length and gain for each road ride on the page,
// by ride id. Only a road ride has a distance (stats.SetRoad).
func (s *Service) routeNumbers(ctx context.Context, rows []db.ListUserRidesRow) (map[string]db.RouteNumbersOfRidesRow, error) {
	var ids []pgtype.UUID
	for _, row := range rows {
		if row.DistanceM != nil {
			ids = append(ids, row.ID)
		}
	}
	out := map[string]db.RouteNumbersOfRidesRow{}
	if len(ids) == 0 {
		return out, nil
	}
	found, err := s.store.Queries.RouteNumbersOfRides(ctx, ids)
	for _, n := range found {
		out[store.UUIDString(n.ID)] = n
	}
	return out, err
}
