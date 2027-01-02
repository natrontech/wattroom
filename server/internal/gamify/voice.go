package gamify

import (
	"context"
	"errors"
	"maps"
	"time"

	"github.com/natrontech/wattroom/server/internal/jobmetrics"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/safego"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

// Lounge XP (docs/SPEC.md XP sources, defaults — tune in alpha): every minute
// in voice pays, double with another rider in the channel, handed over each
// five full minutes and capped per rider per UTC day. Presence is what
// LiveKit reports — the server cannot hear who talks, so "talking" is
// measured as being on the call.
const (
	blockMinutes   = 5
	aloneMinuteXP  = 1
	crewMinuteXP   = 2
	LoungeDailyCap = 240
	voicePoll      = time.Minute
)

// VoiceSource is who is in a voice channel right now, and whether another
// rider is in it with them — the hub, which locks, copies and unlocks on its
// side.
type VoiceSource interface {
	VoiceCompany() map[string]bool
}

// loungeLedger is where a completed block lands: the Service's is the
// database; the tests' is a map.
type loungeLedger interface {
	LoungeBlock(ctx context.Context, riderID string, xp int, at time.Time)
}

// block is a rider's five minutes under way: how many are full, and the XP
// they have come to.
type block struct{ minutes, xp int }

// voiceClock counts each rider's consecutive minutes on a call and pays a
// block every five. Leaving resets the count: five FULL minutes, not five
// minutes in total.
type voiceClock struct {
	blocks map[string]block
	ledger loungeLedger
}

func (c *voiceClock) tick(ctx context.Context, company map[string]bool, now time.Time) {
	maps.DeleteFunc(c.blocks, func(id string, _ block) bool {
		_, here := company[id]
		return !here
	})
	for id, accompanied := range company {
		b := c.blocks[id]
		b.minutes++
		b.xp += aloneMinuteXP
		if accompanied {
			b.xp += crewMinuteXP - aloneMinuteXP
		}
		c.blocks[id] = b
		if b.minutes >= blockMinutes {
			c.blocks[id] = block{}
			c.ledger.LoungeBlock(ctx, id, b.xp, now)
		}
	}
}

// AccrueVoice walks the voice channels once a minute until ctx ends (#467).
// The database work happens on this goroutine, never in the hub.
func (s *Service) AccrueVoice(ctx context.Context, voice VoiceSource) {
	safego.Supervise(s.log, s.now, "voice clock", ctx.Done(), func() { runVoiceClock(ctx, voice, s, s.now) })
}

// runVoiceClock is the ticker loop behind AccrueVoice, pulled out so the
// tests can run it in a synctest bubble against a fake ledger. Exits when
// ctx does.
func runVoiceClock(ctx context.Context, voice VoiceSource, ledger loungeLedger, now func() time.Time) {
	clock := &voiceClock{blocks: make(map[string]block), ledger: ledger}
	ticker := time.NewTicker(voicePoll)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			// Bounded by the poll it runs on: a hung ledger write used to
			// stall the clock itself, so nobody's five minutes completed
			// again (audit 2026-09-09).
			tickCtx, cancel := context.WithTimeout(ctx, voicePoll)
			clock.tick(tickCtx, voice.VoiceCompany(), now())
			cancel()
			jobmetrics.Ran("voice clock", nil)
		}
	}
}

// LoungeBlock implements loungeLedger against the database: the block's ref
// is its minute, so a restart that replays the same minute cannot pay twice,
// and the daily cap is applied in the insert itself.
func (s *Service) LoungeBlock(ctx context.Context, riderID string, xp int, at time.Time) {
	userID, err := store.ParseUUID(riderID)
	if err != nil {
		return
	}
	day := at.UTC().Truncate(24 * time.Hour)
	paid, err := s.store.Queries.AddLoungeXp(ctx, db.AddLoungeXpParams{
		UserID:     userID,
		Xp:         int32(xp), //nolint:gosec // at most blockMinutes × crewMinuteXP
		DayStart:   pgtype.Timestamptz{Time: day, Valid: true},
		DailyCap:   LoungeDailyCap,
		Ref:        at.UTC().Format("2006-01-02T15:04Z"),
		HappenedAt: pgtype.Timestamptz{Time: at, Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return // this minute is paid already
	}
	if err != nil {
		s.log.Error("lounge xp failed", "err", err, "rider", riderID)
		return
	}
	s.settle(ctx, userID, paid > 0, nil)
}
