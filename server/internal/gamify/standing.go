package gamify

import (
	"context"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/stats"
	"github.com/natrontech/wattroom/server/internal/store"
)

// Standing is where a rider's level and rider streak go once something paid
// them XP: the hub, which copies them into every channel the rider stands in,
// so the cozy room can celebrate a level or a week gained, and tells the
// rider's own screens, with the badges just earned. Defined here, where it is
// used; nil leaves the rooms at what the door read.
type Standing interface {
	SetStanding(riderID string, totalXp int64, streakWeeks int, badges []string)
}

// SetStanding wires the hub in.
func (s *Service) SetStanding(to Standing) { s.standing = to }

// tellStanding reads what was just earned and hands it over. It runs after the
// achievements are judged, so a badge's XP is in the level too, and every
// source reaches it: a solo ride, a session's, minutes in voice.
func (s *Service) tellStanding(ctx context.Context, userID pgtype.UUID, badges []string) {
	if s.standing == nil {
		return
	}
	xp, err := s.store.Queries.UserTotalXp(ctx, userID)
	if err != nil {
		s.log.Warn("standing unreadable after xp", "err", err, "rider", store.UUIDString(userID))
		return
	}
	streak := stats.RiderStreak(ctx, s.store.Queries, userID, s.now())
	s.standing.SetStanding(store.UUIDString(userID), xp, streak, badges)
}
