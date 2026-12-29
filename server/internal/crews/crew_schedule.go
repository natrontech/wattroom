package crews

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
	"github.com/natrontech/wattroom/server/internal/workout"
)

// The crew's schedule (#2440, ADR-0058): one calendar for the crew, a plan
// naming the voice channel it will run in or none yet. docs/SPEC.md's roles
// matrix: any member plans and says they are in; the owner and admins move
// and cancel any plan, a member their own; any member who may enter the
// channel starts one. A plan naming a private channel is that channel's —
// to anyone else it does not exist.

// maxPlannedPerCrew is docs/SPEC.md's shelf ceiling, counted the way the
// crew's own schedule counts: upcoming and not yet started.
const maxPlannedPerCrew = 100

func (s *Service) registerCrewSchedule(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/crews/{id}/schedule", s.handleCrewSchedule)
	mux.HandleFunc("POST /api/crews/{id}/schedule", s.handleCrewPlan)
	mux.HandleFunc("PATCH /api/crews/{id}/schedule/{plan}", s.handleCrewMove)
	mux.HandleFunc("DELETE /api/crews/{id}/schedule/{plan}", s.handleCrewCancel)
	mux.HandleFunc("PUT /api/crews/{id}/schedule/{plan}/rsvp", s.handleCrewRsvp)
	mux.HandleFunc("DELETE /api/crews/{id}/schedule/{plan}/rsvp", s.handleCrewRsvp)
	mux.HandleFunc("POST /api/crews/{id}/schedule/{plan}/started", s.handleCrewStarted)
	mux.HandleFunc("GET /api/crews/{id}/calendar/{token}", s.handleCrewCalendar)
	mux.HandleFunc("POST /api/crews/{id}/calendar/rotate", s.handleRotateCrewIcs)
}

// tallyAnswers splits the RSVPs the way every schedule shows them (#1011): an
// "in" is named, an "out" is a number, and the caller's own answer is theirs.
func tallyAnswers(me pgtype.UUID, answers []db.ListCrewRsvpsRow) (going map[string][]riderJSON, out map[string]int, yours map[string]string) {
	going, out, yours = map[string][]riderJSON{}, map[string]int{}, map[string]string{}
	for _, row := range answers {
		id := store.UUIDString(row.SessionID)
		if row.UserID == me {
			yours[id] = rsvpWord(row.Going)
		}
		if !row.Going {
			out[id]++
			continue
		}
		going[id] = append(going[id], riderJSON{ID: store.UUIDString(row.UserID), DisplayName: row.DisplayName})
	}
	return going, out, yours
}

// rosterOf splits the organiser's names (#2797) the way tallyAnswers splits
// the crew's: a row with an answer is out, a row without one is unanswered.
func rosterOf(rows []db.ListCrewPlanRosterRow) (out, unanswered map[string][]riderJSON) {
	out, unanswered = map[string][]riderJSON{}, map[string][]riderJSON{}
	for _, row := range rows {
		id := store.UUIDString(row.SessionID)
		who := riderJSON{ID: store.UUIDString(row.UserID), DisplayName: row.DisplayName}
		if row.Going == nil {
			unanswered[id] = append(unanswered[id], who)
		} else {
			out[id] = append(out[id], who)
		}
	}
	return out, unanswered
}

// handleCrewSchedule is the crew's calendar as the caller may see it.
func (s *Service) handleCrewSchedule(w http.ResponseWriter, r *http.Request) {
	crew, user, role, ok := s.crewByID(w, r)
	if !ok {
		return
	}
	rows, err := s.store.Queries.ListCrewUpcoming(r.Context(), db.ListCrewUpcomingParams{CrewID: crew.ID, Viewer: user.ID})
	if err != nil {
		httpx.Fail(w, s.log, "list crew schedule failed", err, "The schedule could not be loaded.", "crew", store.UUIDString(crew.ID))
		return
	}
	answers, err := s.store.Queries.ListCrewRsvps(r.Context(), crew.ID)
	if err != nil {
		httpx.Fail(w, s.log, "list crew rsvps failed", err, "The schedule could not be loaded.", "crew", store.UUIDString(crew.ID))
		return
	}
	roster, err := s.store.Queries.ListCrewPlanRoster(r.Context(), db.ListCrewPlanRosterParams{
		CrewID: crew.ID, Viewer: user.ID, Administers: protocol.Administers(role),
	})
	if err != nil {
		httpx.Fail(w, s.log, "list crew plan roster failed", err, "The schedule could not be loaded.", "crew", store.UUIDString(crew.ID))
		return
	}
	going, out, yours := tallyAnswers(user.ID, answers)
	outRiders, unansweredRiders := rosterOf(roster)
	sessions := make([]scheduledJSON, 0, len(rows))
	for _, row := range rows {
		id := store.UUIDString(row.ID)
		entry := scheduledJSON{
			ID: id, WorkoutName: row.WorkoutName, WorkoutJSON: s.readable(r.Context(), row.WorkoutJson, user.ID),
			StartsAt: row.StartsAt.Time.Format(time.RFC3339), CreatedBy: row.CreatedBy,
			Going: going[id], Out: out[id], YourAnswer: yours[id],
			// Never below zero: someone can answer and leave between reads.
			Unanswered:       max(0, int(row.Audience)-len(going[id])-out[id]),
			OutRiders:        outRiders[id],
			UnansweredRiders: unansweredRiders[id],
			Mine:             row.CreatedByID == user.ID,
		}
		if row.ChannelID.Valid {
			entry.ChannelID, entry.ChannelName = store.UUIDString(row.ChannelID), row.ChannelName
		}
		sessions = append(sessions, entry)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}

// enterableChannel resolves a plan's channel from the request: "" is none,
// and anything else must be a voice channel of this crew the caller may
// enter — answered as a field error, since it is a pick in a form.
func (s *Service) enterableChannel(w http.ResponseWriter, r *http.Request, crew, viewer pgtype.UUID, raw string) (pgtype.UUID, bool) {
	if raw == "" {
		return pgtype.UUID{}, true
	}
	if id, err := store.ParseUUID(raw); err == nil {
		channel, err := s.store.Queries.GetEnterableVoiceChannel(r.Context(), db.GetEnterableVoiceChannelParams{
			ID: id, CrewID: crew, Viewer: viewer,
		})
		if err == nil {
			return channel.ID, true
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			httpx.Fail(w, s.log, "plan channel lookup failed", err, "That could not be saved. Try again.", "crew", store.UUIDString(crew))
			return pgtype.UUID{}, false
		}
	}
	httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
		"Pick one of this crew's voice channels.", "channelId")
	return pgtype.UUID{}, false
}

func (s *Service) handleCrewPlan(w http.ResponseWriter, r *http.Request) {
	crew, user, _, ok := s.crewByID(w, r)
	if !ok {
		return
	}
	var req struct {
		WorkoutName string    `json:"workoutName"`
		WorkoutJSON string    `json:"workoutJson"`
		StartsAt    time.Time `json:"startsAt"`
		ChannelID   string    `json:"channelId"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	name, valid := checkPlan(w, req.WorkoutName, req.WorkoutJSON, req.StartsAt)
	if !valid {
		return
	}
	route, name, ok := s.planRoad(w, r, req.WorkoutJSON, name, user.ID, crew.ID)
	if !ok {
		return
	}
	channel, ok := s.enterableChannel(w, r, crew.ID, user.ID, req.ChannelID)
	if !ok {
		return
	}
	crewID := store.UUIDString(crew.ID)
	// The shelf counted with the crew's row locked, in the transaction that
	// inserts (#1413): a count and an insert apart are a ceiling a burst
	// walks through. The planner's row first, then the crew's: users before
	// crews, the one lock order in this app.
	tx, err := s.store.Pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, s.log, "plan begin failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	q := s.store.Queries.WithTx(tx)
	if err := q.LockUser(r.Context(), user.ID); err != nil {
		httpx.Fail(w, s.log, "plan lock failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	if err := q.LockCrew(r.Context(), crew.ID); err != nil {
		httpx.Fail(w, s.log, "plan lock failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	planned, err := q.CountCrewUpcoming(r.Context(), crew.ID)
	if err != nil {
		httpx.Fail(w, s.log, "planned session count failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	if planned >= maxPlannedPerCrew {
		httpx.WriteCeiling(w, fmt.Sprintf(
			"This crew has %d sessions planned, the most it can hold. Cancel one, or wait for the next to start, to plan another.",
			maxPlannedPerCrew))
		return
	}
	row, err := q.CreateCrewPlan(r.Context(), db.CreateCrewPlanParams{
		CrewID: crew.ID, ChannelID: channel, WorkoutName: name, WorkoutJson: []byte(req.WorkoutJSON),
		StartsAt: pgTime(req.StartsAt), CreatedBy: user.ID, RouteID: route,
	})
	if err != nil {
		httpx.Fail(w, s.log, "plan failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	// Whoever plans a session is in it until they say otherwise: a crew asked
	// to come reads one name already there, not a plan nobody is riding.
	if err := q.SetRsvp(r.Context(), db.SetRsvpParams{SessionID: row.ID, UserID: user.ID, Going: true}); err != nil {
		httpx.Fail(w, s.log, "planner rsvp failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	// Nothing below is undoable — a mail goes out, a line lands on the
	// timeline — so the row is committed before any of it runs.
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, s.log, "plan commit failed", err, "The session could not be planned. Try again.", "crew", crewID)
		return
	}
	if s.notifier != nil {
		s.notifier.SessionPlanned(crew.ID, channel, workout.PlainName(req.WorkoutJSON, name), req.StartsAt, user.ID)
	}
	s.announceIn(r.Context(), crew.ID, channel, "planned", user.DisplayName, name, req.StartsAt)
	out := scheduledJSON{
		ID: store.UUIDString(row.ID), WorkoutName: row.WorkoutName, WorkoutJSON: s.readable(r.Context(), row.WorkoutJson, user.ID),
		StartsAt: row.StartsAt.Time.Format(time.RFC3339), CreatedBy: user.DisplayName, Mine: true,
		Going: []riderJSON{{ID: store.UUIDString(user.ID), DisplayName: user.DisplayName}}, YourAnswer: rsvpWord(true),
	}
	if channel.Valid {
		out.ChannelID = store.UUIDString(channel)
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// announceIn is announce for a crew's plan (#359, #570): the line lands on
// the timeline of the channel the plan names, and the lobby ping is what
// makes every schedule on screen re-fetch — the crew's (#2324).
func (s *Service) announceIn(ctx context.Context, crew, channel pgtype.UUID, verb, actor, workout string, startsAt time.Time) {
	if s.presence == nil {
		return
	}
	if channel.Valid {
		s.presence.SessionAnnounce(store.UUIDString(channel), verb, actor, workout, startsAt)
	}
	s.changed(ctx, crew)
}

// crewPlan is the plan in the URL, if the caller may see it.
func (s *Service) crewPlan(w http.ResponseWriter, r *http.Request, crew, viewer pgtype.UUID) (db.GetCrewPlanRow, bool) {
	id, err := store.ParseUUID(r.PathValue("plan"))
	if err == nil {
		var plan db.GetCrewPlanRow
		plan, err = s.store.Queries.GetCrewPlan(r.Context(), db.GetCrewPlanParams{ID: id, CrewID: crew, Viewer: viewer})
		if err == nil {
			return plan, true
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			httpx.Fail(w, s.log, "plan lookup failed", err, "That could not be loaded. Try again.", "crew", store.UUIDString(crew))
			return db.GetCrewPlanRow{}, false
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned session does not exist.")
	return db.GetCrewPlanRow{}, false
}

// mayRearrange is the matrix's "move / cancel": the crew's owner and admins
// any plan, a member their own.
func mayRearrange(w http.ResponseWriter, role string, plan db.GetCrewPlanRow, user pgtype.UUID) bool {
	if protocol.Administers(role) || plan.CreatedBy == user {
		return true
	}
	httpx.WriteError(w, http.StatusForbidden, "forbidden",
		"Only whoever planned it, or the crew's owner or an admin, can change this plan.")
	return false
}

func (s *Service) handleCrewMove(w http.ResponseWriter, r *http.Request) {
	crew, user, role, ok := s.crewByID(w, r)
	if !ok {
		return
	}
	var req struct {
		StartsAt time.Time `json:"startsAt"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	if !plannableAt(req.StartsAt) {
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"A session is planned between now and three months out.", "startsAt")
		return
	}
	plan, ok := s.crewPlan(w, r, crew.ID, user.ID)
	if !ok || !mayRearrange(w, role, plan, user.ID) {
		return
	}
	if _, err := s.store.Queries.MoveCrewPlan(r.Context(), db.MoveCrewPlanParams{
		ID: plan.ID, CrewID: crew.ID, StartsAt: pgTime(req.StartsAt),
	}); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned session does not exist.")
		return
	} else if err != nil {
		httpx.Fail(w, s.log, "move plan failed", err, "The plan could not be moved. Try again.", "crew", store.UUIDString(crew.ID))
		return
	}
	// A move to the time it had is not a move (#1639): no mail, no line, and
	// the declines stand. A real one asks the decliners again (#1011).
	if !plan.StartsAt.Time.Equal(req.StartsAt) {
		if err := s.store.Queries.ClearSessionDeclines(r.Context(), plan.ID); err != nil {
			s.log.Warn("clearing declines after a move failed", "err", err, "session", store.UUIDString(plan.ID))
		}
		if s.notifier != nil {
			s.notifier.SessionRescheduled(crew.ID, plan.ChannelID, workout.PlainName(string(plan.WorkoutJson), plan.WorkoutName), req.StartsAt, user.ID)
		}
		s.announceIn(r.Context(), crew.ID, plan.ChannelID, "moved", user.DisplayName, plan.WorkoutName, req.StartsAt)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Service) handleCrewCancel(w http.ResponseWriter, r *http.Request) {
	crew, user, role, ok := s.crewByID(w, r)
	if !ok {
		return
	}
	plan, ok := s.crewPlan(w, r, crew.ID, user.ID)
	if !ok || !mayRearrange(w, role, plan, user.ID) {
		return
	}
	row, err := s.store.Queries.DeleteCrewPlan(r.Context(), db.DeleteCrewPlanParams{ID: plan.ID, CrewID: crew.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That planned session does not exist.")
		return
	}
	if err != nil {
		httpx.Fail(w, s.log, "cancel plan failed", err, "The plan could not be removed. Try again.", "crew", store.UUIDString(crew.ID))
		return
	}
	// A session already been and gone is not news (#839).
	if s.notifier != nil && row.StartsAt.Time.After(time.Now()) {
		s.notifier.SessionCancelled(crew.ID, row.ChannelID, workout.PlainName(string(plan.WorkoutJson), row.WorkoutName), row.StartsAt.Time, user.ID)
	}
	s.announceIn(r.Context(), crew.ID, row.ChannelID, "cancelled", user.DisplayName, row.WorkoutName, time.Time{})
	w.WriteHeader(http.StatusNoContent)
}

// roadPlansCancelled tells the crew of the plans a rider's leaving or ban
// took with it (#4150), as handleCrewCancel tells it of one.
func (s *Service) roadPlansCancelled(ctx context.Context, crew pgtype.UUID, plans []db.CancelPlannerRoadPlansRow, actor db.User) {
	for _, plan := range plans {
		if s.notifier != nil && plan.StartsAt.Time.After(time.Now()) {
			s.notifier.SessionCancelled(crew, plan.ChannelID, workout.PlainName(string(plan.WorkoutJson), plan.WorkoutName), plan.StartsAt.Time, actor.ID)
		}
		s.announceIn(ctx, crew, plan.ChannelID, "cancelled", actor.DisplayName, plan.WorkoutName, time.Time{})
	}
}

// handleCrewRsvp is handleRsvp for the crew's plans: PUT writes the answer —
// `{"going": false}` to decline, no body for "in" — and DELETE takes it back.
func (s *Service) handleCrewRsvp(w http.ResponseWriter, r *http.Request) {
	crew, user, _, ok := s.crewByID(w, r)
	if !ok {
		return
	}
	going, ok := rsvpAnswer(w, r)
	if !ok {
		return
	}
	plan, ok := s.crewPlan(w, r, crew.ID, user.ID)
	if !ok {
		return
	}
	var err error
	if r.Method == http.MethodDelete {
		err = s.store.Queries.ClearRsvp(r.Context(), db.ClearRsvpParams{SessionID: plan.ID, UserID: user.ID})
	} else {
		err = s.store.Queries.SetRsvp(r.Context(), db.SetRsvpParams{SessionID: plan.ID, UserID: user.ID, Going: going})
	}
	if err != nil {
		httpx.Fail(w, s.log, "rsvp failed", err, "That could not be saved. Try again.", "crew", store.UUIDString(crew.ID))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleCrewStarted starts a plan (#2440): it marks the plan started, once,
// and opens a session of the crew's own (docs/SESSIONS.md), in no voice
// channel, with the caller as its coach. A body naming a channel, from a
// client older than that, is read and let go.
func (s *Service) handleCrewStarted(w http.ResponseWriter, r *http.Request) {
	crew, user, role, ok := s.crewByID(w, r)
	if !ok {
		return
	}
	var req struct {
		ChannelID string `json:"channelId"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil && !errors.Is(err, io.EOF) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That request could not be read.")
		return
	}
	plan, ok := s.crewPlan(w, r, crew.ID, user.ID)
	if !ok {
		return
	}
	if plan.StartedAt.Valid {
		httpx.WriteError(w, http.StatusConflict, "conflict", "That planned session was already started.")
		return
	}
	// What the session opens with, read before the plan is marked, so the
	// mark holds the plan's row for the open alone.
	var (
		workoutJSON string
		route       *protocol.ControlRoute
		awaited     []protocol.RsvpRider
	)
	if s.presence != nil {
		if workoutJSON, ok = s.sessionCut(w, r, plan.WorkoutJson); !ok {
			return
		}
		// On its road from its first metre (#3103), the planner's route
		// whoever starts it.
		if s.roads != nil {
			var err error
			if route, err = s.roads.CrewRoute(r.Context(), string(plan.WorkoutJson)); err != nil {
				httpx.Fail(w, s.log, "plan road read failed", err, "The road could not be read just now. Start the session again in a moment.", "crew", store.UUIDString(crew.ID))
				return
			}
		}
		// Who said they are in, for its start line (#3228): only a plan on
		// a road stands on one.
		if route != nil {
			answers, err := s.store.Queries.ListCrewRsvps(r.Context(), crew.ID)
			if err != nil {
				httpx.Fail(w, s.log, "plan rsvps read failed", err, "The plan could not be read just now. Start the session again in a moment.", "crew", store.UUIDString(crew.ID))
				return
			}
			for _, a := range answers {
				if a.SessionID == plan.ID && a.Going {
					awaited = append(awaited, protocol.RsvpRider{ID: store.UUIDString(a.UserID), Name: a.DisplayName})
				}
			}
		}
	}
	// The plan is marked in the transaction its session opens in. The mark
	// holds the plan's row until the commit, so a second Start at the same
	// moment waits, finds the plan started and opens nothing. Each Start
	// used to open a session before either marked the plan, and the loser's
	// ran on in the crew's live list with no plan behind it. A refused open
	// rolls the mark back.
	tx, err := s.store.Pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, s.log, "start plan begin failed", err, "That could not be saved. Try again.", "crew", store.UUIDString(crew.ID))
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	// No channel to stamp: the plan keeps whatever it named.
	n, err := s.store.Queries.WithTx(tx).StartCrewPlan(r.Context(), db.StartCrewPlanParams{ID: plan.ID, CrewID: crew.ID})
	if err != nil {
		httpx.Fail(w, s.log, "start plan failed", err, "That could not be saved. Try again.", "crew", store.UUIDString(crew.ID))
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusConflict, "conflict", "That planned session was already started.")
		return
	}
	var sessionID string
	if s.presence != nil {
		// The starter's numbers with them: the hub turns a plan's steps in
		// watts into fractions of the picker's FTP, so each rider rides it at
		// their own (#4628). Without an FTP the watts stayed the planner's
		// for everyone.
		rider := store.RiderOf(user)
		rider.Role = role
		id, code, message := s.presence.OpenSession(protocol.CrewSessionPlace(store.UUIDString(crew.ID), ""), rider, plan.WorkoutName, workoutJSON, route, store.UUIDString(plan.CreatedBy), store.UUIDString(plan.ID), awaited)
		if code != "" {
			status := http.StatusBadRequest
			if code == "conflict" {
				status = http.StatusConflict
			}
			httpx.WriteError(w, status, code, message)
			return
		}
		// A plan on a road opens on its start line (#3228), at the
		// session's own address like every other.
		sessionID = id
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, s.log, "start plan commit failed", err, "That could not be saved. Try again.", "crew", store.UUIDString(crew.ID))
		return
	}
	// The plan leaves every schedule on screen; the session's own start is
	// what the channel's timeline says, on the tick.
	s.changed(r.Context(), crew.ID)
	// The session's id too (#2599): the starter goes to the ride, not to the
	// channel's lobby with the count-in already running.
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"sessionId": sessionID})
}

// GiveBackPlan puts a started plan back on the calendar (#4562): the hub
// calls it when the session the plan opened is cancelled before its
// count-in, so the plan does not leave with a ride that never happened.
func (s *Service) GiveBackPlan(ctx context.Context, crewID, planID string) error {
	crew, err := store.ParseUUID(crewID)
	if err != nil {
		return fmt.Errorf("give back plan: crew: %w", err)
	}
	plan, err := store.ParseUUID(planID)
	if err != nil {
		return fmt.Errorf("give back plan: plan: %w", err)
	}
	n, err := s.store.Queries.GiveBackCrewPlan(ctx, db.GiveBackCrewPlanParams{ID: plan, CrewID: crew})
	if err != nil {
		return fmt.Errorf("give back plan: %w", err)
	}
	if n > 0 {
		s.changed(ctx, crew)
	}
	return nil
}
