// The background loops main starts beside the listener: the star count the
// landing page shows, and the sweep of expired sessions.
package main

import (
	"github.com/natrontech/wattroom/server/internal/jobmetrics"
	// The zone database, embedded rather than the host's (#858): session mail
	// formats times in each rider's zone, and a distroless image is not where
	// that should depend on what the base layer happens to ship.
	_ "time/tzdata"

	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/safego"
	"github.com/natrontech/wattroom/server/internal/store"
)

// pollStars keeps the repo's star count fresh in the background so the landing
// page reads one number from us instead of every visitor calling GitHub — no
// visitor's address needs to reach GitHub for a star count. Zero means
// unknown (not fetched yet, or GitHub unreachable) and the page hides it.
// The feedback issuer's WATTROOM_GITHUB_TOKEN rides along when set:
// unauthenticated api.github.com allows 60 requests an hour per address,
// shared with everything else behind the box's egress, and in production
// that ran dry (#2689).
// ponytail: fixed 15 min refresh, no ETag — stars are not a live metric.
func pollStars(ctx context.Context, log *slog.Logger) *atomic.Int64 {
	var stars atomic.Int64
	token := os.Getenv("WATTROOM_GITHUB_TOKEN")
	safego.Supervise(log, time.Now, "github stars poll", ctx.Done(), func() {
		for {
			n, err := fetchStars(ctx, token)
			jobmetrics.Ran("github stars poll", err)
			if err != nil {
				log.Warn("github stars unavailable", "err", err)
			} else {
				stars.Store(n)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(15 * time.Minute):
			}
		}
	})
	return &stars
}

func fetchStars(ctx context.Context, token string) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		"https://api.github.com/repos/natrontech/wattroom", nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("github answered %s", res.Status)
	}
	var body struct {
		Stars int64 `json:"stargazers_count"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&body); err != nil {
		return 0, err
	}
	return body.Stars, nil
}

// touchLastActive stamps everyone with WattRoom open as active, once a
// minute (docs/spec/crew.md): the query writes in five-minute steps, so a
// rider's row changes at most that often. Holding the lobby socket is being
// online; this is what is left of it once they close the app.
// ponytail: one UPDATE a minute over everyone online, a few hundred ids at
// most on one instance; batch it when it shows up in the slow-query log.
func touchLastActive(ctx context.Context, log *slog.Logger, st *store.Store, online interface{ OnlineIDs() []string }) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		var ids []pgtype.UUID
		for _, id := range online.OnlineIDs() {
			if uuid, err := store.ParseUUID(id); err == nil {
				ids = append(ids, uuid)
			}
		}
		if len(ids) == 0 {
			continue
		}
		err := st.Queries.TouchLastActive(ctx, ids)
		jobmetrics.Ran("last active", err)
		if err != nil {
			log.Warn("last active stamp failed", "err", err, "riders", len(ids))
		}
	}
}
