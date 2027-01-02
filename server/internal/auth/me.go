// The signed-in rider's own record: /api/me and the writes to it.
package auth

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/avatars"
	"github.com/natrontech/wattroom/server/internal/httpx"
	"github.com/natrontech/wattroom/server/internal/protocol"
	"github.com/natrontech/wattroom/server/internal/stats"
	"github.com/natrontech/wattroom/server/internal/status"
	"github.com/natrontech/wattroom/server/internal/store"
	"github.com/natrontech/wattroom/server/internal/store/db"
)

type meResponse struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
	// The sign-in provider's photo until the rider uploads one (#1353); then
	// /api/riders/{id}/avatar?v=<set time>, so a replaced picture is a new
	// address everywhere.
	AvatarURL *string `json:"avatarUrl,omitempty"`
	// Lifetime XP — the level and its ring derive from this (docs/SPEC.md).
	TotalXp  int64 `json:"totalXp"`
	FtpWatts int16 `json:"ftpWatts"`
	WeightKg int16 `json:"weightKg"`
	// Where each of those two came from (#1484): "default" — nobody chose it,
	// the account was created with the app's opening guess; "manual" — the
	// rider set it; "ramp" — a ramp test measured it. Every FTP-relative
	// target, the execution score, the XP bonus, the category and the load all
	// scale from FtpWatts (docs/SPEC.md), so a client has to be able to tell a
	// measurement from a placeholder before it prints one as the other.
	FtpSource    string `json:"ftpSource"`
	WeightSource string `json:"weightSource"`
	// The HR anchor (ADR-0014), on the account since #1571; absent until set.
	Lthr *int16 `json:"lthr,omitempty"`
	// The FTP auto-detect prompt (#26): filled when the 90-day curve outgrows
	// the setting. A suggestion, never an application — FTP moves every
	// workout's difficulty (docs/SPEC.md).
	SuggestedFtp int `json:"suggestedFtp,omitempty"`
	// The LTHR prompt (#1620, docs/SPEC.md): the last-20-minute average heart
	// rate of a qualifying solo 30-minute ride, when it outgrows the set LTHR
	// by more than 2 %. Absent until the rider HAS an LTHR — there is nothing
	// for an average to exceed — and, like the FTP one, never applied here.
	SuggestedLthr int `json:"suggestedLthr,omitempty"`
	// The commissaire's tap (ADR-0067, #3629): a rider who races, whose
	// answered weight has gone RaceWeightConfirmDays unconfirmed, is asked in
	// the FTP prompt to confirm it. Never a gate: unanswered, they race unranked.
	WeightConfirmDue bool `json:"weightConfirmDue,omitempty"`
	// Whether LiveKit is configured — the client hides voice/cam controls
	// instead of serving 404s on click (#219, capability gating).
	AvEnabled bool `json:"avEnabled"`
	// Whether LiveKit answered the server's last check (#2850): configured
	// and down, the client draws Join voice disabled with a one-line hint
	// rather than a join that fails four ways.
	AvReachable bool `json:"avReachable"`
	// Whether GIF search is configured (#878) — same gating, for the
	// composer's picker button.
	GifsEnabled bool `json:"gifsEnabled"`
	// The VAPID public key when Web Push is configured (internal/push); absent,
	// Settings shows no push switches.
	PushKey string `json:"pushKey,omitempty"`
	// The evidence behind the suggestion, for the prompt's copy.
	Best20m int `json:"best20m,omitempty"`
	// Which providers this account signs in with. Drives the profile's
	// connect rows (#719), so an absent one is an offer, not just copy.
	Providers []string `json:"providers,omitempty"`
	// How many ways into this account there are: its providers and its
	// passkeys (#2879). With one, the profile draws that one's Disconnect or
	// Remove disabled with the reason — the server refuses to take the last
	// (refuseIfLastCredential), and asking first only to be refused is a
	// button that fails. Zero when the count could not be read: nothing is
	// then disabled, and the server's refusal still stands.
	Credentials int32 `json:"credentials"`
	// Auto-upload rides to the rider's own Strava (#34, default true).
	StravaUpload bool `json:"stravaUpload"`
	// Send the map of a ride on their own route with it (default true).
	StravaMap bool `json:"stravaMap"`
	// Email notifications for planned sessions (#117): the address is typed
	// in on the profile, the opt-in defaults off, and MailAvailable hides the
	// section entirely on servers that cannot send.
	Email         *string `json:"email,omitempty"`
	NotifyPlanned bool    `json:"notifyPlanned"`
	MailAvailable bool    `json:"mailAvailable,omitempty"`
	// The address as a recovery attribute (#781, ADR-0029). EmailVerified is
	// the only one of the three that means "this rider can be reached";
	// EmailPending is an address awaiting its link, and EmailRequired marks an
	// account onboarded with the requirement — new accounts must confirm,
	// older ones are asked.
	EmailVerified bool    `json:"emailVerified"`
	EmailPending  *string `json:"emailPending,omitempty"`
	EmailRequired bool    `json:"emailRequired"`
	// When "send again" will send again (#1608): inside the resend window
	// the server answers success and mails nothing, and the gate used to
	// show "Sending…" and then nothing at all.
	EmailResendAt *time.Time `json:"emailResendAt,omitempty"`
	// Appearance follows the account (#326). Nil: no device has chosen yet;
	// "": the default, chosen. The client tells the two apart.
	AccentPalette *string `json:"accentPalette"`
	ColorScheme   *string `json:"colorScheme"`
	// The IANA zone the browser last reported (#858). The client compares it
	// with what this device says and reports a difference; nil means nothing
	// has yet, and email falls back to the server's zone.
	Timezone *string `json:"timezone,omitempty"`
	// The crew the sidebar opens in on every device (#2144), chosen by a rider
	// in more than one; absent until chosen, and the client falls back to the
	// crew of the room they stand in, then the first.
	HomeCrewID *string `json:"homeCrewId,omitempty"`
	// The invite a rider was sent to and has not joined (#2144): the crew's
	// code, while it still opens a crew and they are in none. The landing
	// follows it — the deep link lived in one tab, and a new account's email
	// confirmation opens another.
	PendingInvite string `json:"pendingInvite,omitempty"`
	// The rider's own status (ADR-0060), absent when none or cleared — what
	// the editor opens on.
	StatusLine *protocol.StatusLine `json:"statusLine"`
	// The rider's own reaction set (#2722), the base set until they pick.
	Cheers []string `json:"cheers"`
	// The rider's figure (ADR-0073, #3342). Null fields ride the neutral
	// figure's value; FigureAsked is true once a save or a skip has answered
	// the card, on any device.
	Figure      FigureChoice `json:"figure"`
	FigureAsked bool         `json:"figureAsked"`
	// What they wear in the cozy room (handleSetLoungeLook); empty is seeded.
	LoungeLook *string `json:"loungeLook,omitempty"`
}

func (s *Service) handleMe(w http.ResponseWriter, r *http.Request) {
	user, ok := s.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s.fullMe(r.Context(), user))
}

// wholeNumber rounds a typed number to the whole one the account keeps. One
// past the column's size stops at its edge, where the range checks refuse it.
func wholeNumber(n float64) int16 {
	return int16(math.Round(max(math.MinInt16, min(math.MaxInt16, n))))
}

func (s *Service) handleUpdateMe(w http.ResponseWriter, r *http.Request) {
	user, ok := s.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}

	var req struct {
		DisplayName string `json:"displayName"`
		// Read as typed and rounded below: "72.5" kg is an answer, and a number
		// too big for the column gets the range named, not "could not be read".
		FtpWatts float64 `json:"ftpWatts"`
		WeightKg float64 `json:"weightKg"`
		// Pointer: absent keeps the current value — a client that predates
		// the field must not silently switch uploads off.
		StravaUpload  *bool   `json:"stravaUpload"`
		StravaMap     *bool   `json:"stravaMap"`
		Email         *string `json:"email"`
		NotifyPlanned *bool   `json:"notifyPlanned"`
		// Pointer for the same reason: absent keeps the anchor. Zero clears
		// it — it is out of range anyway, and a JSON null cannot be told
		// from absent here (#1571).
		Lthr *float64 `json:"lthr"`
		// Who is claiming these two numbers (#1484). Absent is the common
		// case and means "read it from the write": a value that differs from
		// the stored one was set by the rider, and one that does not leaves
		// the source alone — so the Strava toggle and the email form, which
		// both PATCH the current FTP back unchanged, cannot promote a
		// placeholder to an answer. Present ("manual"/"ramp") is a client
		// saying so outright: the first-run ask, where keeping the prefilled
		// 200 W IS the rider's answer, and the ramp test's own save.
		FtpSource    *string `json:"ftpSource"`
		WeightSource *string `json:"weightSource"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That profile update could not be read.")
		return
	}
	// Same bounds as the schema CHECKs and the web store — one source, docs/SPEC.md.
	// Trimmed and counted in runes (audit 2026-09-09): a byte count refused
	// a 21-character Cyrillic name, and " " was a valid one.
	req.DisplayName = strings.TrimSpace(req.DisplayName)
	ftpWatts, weightKg := wholeNumber(req.FtpWatts), wholeNumber(req.WeightKg)
	lthr := user.Lthr
	if req.Lthr != nil {
		bpm := wholeNumber(*req.Lthr)
		lthr = &bpm
	}

	switch {
	case utf8.RuneCountInString(req.DisplayName) == 0 || utf8.RuneCountInString(req.DisplayName) > 60:
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"Display name has to be 1-60 characters.", "displayName")
		return
	case ftpWatts < protocol.MinFtpWatts || ftpWatts > protocol.MaxFtpWatts:
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			fmt.Sprintf("FTP has to be between %d and %d W.", protocol.MinFtpWatts, protocol.MaxFtpWatts), "ftpWatts")
		return
	case weightKg < protocol.MinWeightKg || weightKg > protocol.MaxWeightKg:
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			fmt.Sprintf("Weight has to be between %d and %d kg.", protocol.MinWeightKg, protocol.MaxWeightKg), "weightKg")
		return
	case req.Lthr != nil && *lthr != 0 && (*lthr < protocol.MinLthrBpm || *lthr > protocol.MaxLthrBpm):
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			fmt.Sprintf("LTHR has to be between %d and %d bpm.", protocol.MinLthrBpm, protocol.MaxLthrBpm), "lthr")
		return
	case !claimableSource(req.FtpSource):
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"An FTP is either set by you or measured by a ramp test.", "ftpSource")
		return
	case !claimableSource(req.WeightSource):
		httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
			"A weight is either set by you or measured by a ramp test.", "weightSource")
		return
	}
	if req.Lthr != nil && *lthr == 0 {
		lthr = nil
	}

	stravaUpload := user.StravaUpload
	if req.StravaUpload != nil {
		stravaUpload = *req.StravaUpload
	}
	stravaMap := user.StravaMap
	if req.StravaMap != nil {
		stravaMap = *req.StravaMap
	}
	// The address is a two-step ceremony now (#781): this stores a pending
	// address and mails a link, and only the confirm handler moves it across.
	// The profile write below never touches `email`; clearing goes through
	// ClearUserEmail after it.
	clearing := req.Email != nil && strings.TrimSpace(*req.Email) == ""
	current := user
	if req.Email != nil && !clearing {
		var ok bool
		if current, ok = s.emailUpdate(r.Context(), w, user, *req.Email); !ok {
			return
		}
	}
	hasEmail := current.Email != nil && !clearing
	notify := user.NotifyPlanned
	if req.NotifyPlanned != nil {
		notify = *req.NotifyPlanned
	}
	// Nothing to send to and nothing on the way: the opt-in cannot stand. A
	// pending address keeps it, so ticking the box while confirming does not
	// silently untick itself — ListRoomNotifyTargets skips a null address
	// anyway, so the setting is inert until the link is followed.
	if !hasEmail && current.EmailPending == nil {
		notify = false
	}
	updated, err := s.store.Queries.UpdateUserProfile(r.Context(), db.UpdateUserProfileParams{
		ID: user.ID, DisplayName: req.DisplayName, FtpWatts: ftpWatts,
		WeightKg: weightKg, StravaUpload: stravaUpload, StravaMap: stravaMap,
		NotifyPlanned: notify, Lthr: lthr,
		FtpSource:    nextSource(protocol.SourceOf(user.FtpSource), req.FtpSource, user.FtpWatts != ftpWatts),
		WeightSource: nextSource(protocol.SourceOf(user.WeightSource), req.WeightSource, user.WeightKg != weightKg),
		// A claimed weight is an answer for it, the commissaire's tap among
		// them (ADR-0067); the query moves the dates.
		WeightClaimed: req.WeightSource != nil,
	})
	if err != nil {
		httpx.Fail(w, s.log, "profile update failed", err, "Your profile could not be saved. Try again.")
		return
	}
	if clearing {
		if updated, ok = s.clearEmail(r.Context(), w, updated); !ok {
			return
		}
	}
	if s.live != nil {
		s.live.SetProfile(store.RiderOf(updated))
	}
	// The client replaces its whole `me` with this response — it has to be as
	// complete as GET /api/me, or providers/AV/FTP-suggestion/XP vanish on save.
	httpx.WriteJSON(w, http.StatusOK, s.fullMe(r.Context(), updated))
}

// LiveProfile is the hub, as far as a profile save reaches it: a rider
// standing in a voice channel carries their FTP, weight and name on every
// open socket, captured when it opened. Without the push, a mid-session FTP
// change is scored against the old one until they reconnect — and a weight
// changed mid-session would reach a race's flag still dated as settled.
type LiveProfile interface {
	SetProfile(p protocol.Rider)
}

// Live is the hub, as far as auth reaches it: a saved profile, and a session
// ending (session.go).
type Live interface {
	LiveProfile
	LiveSessions
}

// SetLive wires the hub in after construction, the same shape SetMailer uses.
func (s *Service) SetLive(l Live) { s.live = l }

// handleSetAvatar takes the rider's own picture (#1353): the same trust
// boundary as a pasted chat image and a crew's picture — bounded read, type
// sniffed from the bytes. The response is the full `me`, like every other
// write to the record, so the client swaps its copy and every surface draws
// the new address.
func (s *Service) handleSetAvatar(w http.ResponseWriter, r *http.Request) {
	user, ok := s.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	data, mime, ok := httpx.ReadImageUpload(w, r)
	if !ok {
		return
	}
	setAt := time.Now()
	url := avatars.Path(user.ID, setAt)
	updated, err := s.store.Queries.SetUserAvatar(r.Context(), db.SetUserAvatarParams{
		ID: user.ID, Mime: mime, Image: data,
		SetAt:     pgtype.Timestamptz{Time: setAt, Valid: true},
		AvatarUrl: &url,
	})
	if err != nil {
		httpx.Fail(w, s.log, "avatar save failed", err, "The picture could not be saved.", "user", store.UUIDString(user.ID))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s.fullMe(r.Context(), updated))
}

// maxPaletteChoice bounds the stored palette choice: the client's own JSON
// ({"kind":"preset","identity":"tron"}) is under 40 bytes; anything near this
// is junk.
const maxPaletteChoice = 120

// handleUpdateAppearance stores the theme identity and the scheme toggle on
// the account (#326), so the next device shows the same room. Both stay
// opaque to the server beyond bounds — the palette is the client's choice
// JSON, the scheme "", "dark" or "light". Absent keeps the current value; ""
// is the default chosen on purpose, distinct from never chosen (null), which
// the client reads as "push what this device has".
func (s *Service) handleUpdateAppearance(w http.ResponseWriter, r *http.Request) {
	user, ok := s.RequireUser(w, r, "Not signed in.")
	if !ok {
		return
	}
	var req struct {
		AccentPalette *string `json:"accentPalette"`
		ColorScheme   *string `json:"colorScheme"`
	}
	if err := httpx.DecodeStrict(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_request", "That appearance update could not be read.")
		return
	}
	palette := user.AccentPalette
	if req.AccentPalette != nil {
		if len(*req.AccentPalette) > maxPaletteChoice {
			httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
				"That palette choice is not one the app makes.", "accentPalette")
			return
		}
		palette = req.AccentPalette
	}
	scheme := user.ColorScheme
	if req.ColorScheme != nil {
		switch *req.ColorScheme {
		case "", "dark", "light":
			scheme = req.ColorScheme
		default:
			httpx.WriteFieldError(w, http.StatusBadRequest, "validation_error",
				"Scheme has to be dark, light, or empty for auto.", "colorScheme")
			return
		}
	}
	updated, err := s.store.Queries.UpdateUserAppearance(r.Context(), db.UpdateUserAppearanceParams{
		ID: user.ID, AccentPalette: palette, ColorScheme: scheme,
	})
	if err != nil {
		httpx.Fail(w, s.log, "appearance update failed", err, "Your appearance could not be saved. Try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s.fullMe(r.Context(), updated))
}

// fullMe is the complete GET/PATCH /api/me body: toMe plus the fields that
// need extra queries or service config.
func (s *Service) fullMe(ctx context.Context, user db.User) meResponse {
	response := s.toMe(user)
	response.AvEnabled = s.avEnabled
	response.AvReachable = s.avEnabled && (s.avReachable == nil || s.avReachable())
	response.GifsEnabled = s.gifsEnabled
	response.PushKey = s.pushKey
	// Each of these is optional: a failure leaves its field empty rather
	// than failing the whole record. What it may not do is pass unnoticed
	// (#2258) — the Providers list drives the profile's connect rows (#719),
	// so a transient failure used to answer 200 with the account rendered as
	// holding no sign-in provider at all, and nothing anywhere said so.
	if best, err := s.store.Queries.Best20mIn90Days(ctx, user.ID); err != nil {
		s.log.Warn("me: best 20m unavailable", "err", err, "user", store.UUIDString(user.ID))
	} else if suggested, ok := protocol.SuggestFTP(int(best), int(user.FtpWatts)); ok {
		response.SuggestedFtp = suggested
		response.Best20m = int(best)
	}
	// SPEC's LTHR-from-a-ride rule (#1620). Only asked when the rider has an
	// LTHR set: without one there is no number for a ride's average to exceed,
	// and the ramp test is where a first one comes from.
	if user.Lthr != nil {
		if best, err := s.store.Queries.BestLast20mHRIn90Days(ctx, user.ID); err != nil {
			s.log.Warn("me: last-20 HR unavailable", "err", err, "user", store.UUIDString(user.ID))
		} else if suggested, ok := stats.SuggestLTHR(int(best), int(*user.Lthr)); ok {
			response.SuggestedLthr = suggested
		}
	}
	// A default weight has nothing to confirm: the closing card sends that
	// rider to set it. The race query only runs once the date is due.
	if protocol.SourceOf(user.WeightSource) != sourceDefault &&
		protocol.WeightUnconfirmed(store.Millis(user.WeightConfirmedAt), time.Now()) {
		if raced, err := s.store.Queries.HasRaced(ctx, user.ID); err != nil {
			s.log.Warn("me: race history unavailable", "err", err, "user", store.UUIDString(user.ID))
		} else {
			response.WeightConfirmDue = raced
		}
	}
	if providers, err := s.store.Queries.ListUserProviders(ctx, user.ID); err != nil {
		s.log.Warn("me: provider list unavailable — the profile will draw no connected accounts", "err", err, "user", store.UUIDString(user.ID))
	} else {
		response.Providers = providers
	}
	if total, err := s.store.Queries.CountUserCredentials(ctx, user.ID); err != nil {
		s.log.Warn("me: credential count unavailable", "err", err, "user", store.UUIDString(user.ID))
	} else {
		response.Credentials = total
	}
	if xp, err := s.store.Queries.UserTotalXp(ctx, user.ID); err != nil {
		s.log.Warn("me: total xp unavailable", "err", err, "user", store.UUIDString(user.ID))
	} else {
		response.TotalXp = xp
	}
	// No row is no invite, which is the ordinary case and not worth a line.
	if code, err := s.store.Queries.PendingCrewInvite(ctx, user.ID); err == nil {
		response.PendingInvite = code
	} else if !errors.Is(err, pgx.ErrNoRows) {
		s.log.Warn("me: pending invite unavailable", "err", err, "user", store.UUIDString(user.ID))
	}
	return response
}

func (s *Service) toMe(u db.User) meResponse {
	return meResponse{
		StravaUpload:  u.StravaUpload,
		StravaMap:     u.StravaMap,
		ID:            store.UUIDString(u.ID),
		DisplayName:   u.DisplayName,
		AvatarURL:     u.AvatarUrl,
		FtpWatts:      u.FtpWatts,
		WeightKg:      u.WeightKg,
		FtpSource:     protocol.SourceOf(u.FtpSource),
		WeightSource:  protocol.SourceOf(u.WeightSource),
		Lthr:          u.Lthr,
		Email:         u.Email,
		NotifyPlanned: u.NotifyPlanned,
		MailAvailable: s.mailer != nil,
		EmailVerified: u.EmailVerifiedAt.Valid,
		EmailPending:  u.EmailPending,
		EmailRequired: u.EmailRequired,
		EmailResendAt: resendAt(u),
		AccentPalette: u.AccentPalette,
		ColorScheme:   u.ColorScheme,
		Timezone:      u.Timezone,
		HomeCrewID:    homeCrew(u),
		StatusLine:    status.OfUser(u, time.Now()),
		Cheers:        CheerSet(u.Cheers),
		Figure:        FigureOf(u),
		FigureAsked:   u.FigureAskedAt.Valid,
		LoungeLook:    u.LoungeLook,
	}
}

func homeCrew(u db.User) *string {
	if !u.HomeCrewID.Valid {
		return nil
	}
	id := store.UUIDString(u.HomeCrewID)
	return &id
}

// The provenance of the two profile numbers (#1484), one vocabulary for the
// column CHECK, the API and the client.
const (
	sourceDefault = protocol.SourceDefault
	sourceManual  = "manual" // the rider set it, by typing it or accepting a suggestion
	sourceRamp    = "ramp"   // a ramp test measured it
)

// claimableSource: a client may claim only the two sources that mean somebody
// answered. "default" is the server's word for an account nobody has answered
// for yet, and nothing can talk its way back into it.
func claimableSource(claim *string) bool {
	return claim == nil || *claim == sourceManual || *claim == sourceRamp
}

// nextSource is the whole rule in one place: an outright claim wins, then a
// changed value is the rider's own, and otherwise the source stands. The last
// branch is what keeps every incidental PATCH of the profile — the Strava
// toggle, the email form, an appearance save that round-trips the numbers —
// from promoting the app's guess to the rider's answer.
func nextSource(current string, claim *string, changed bool) *string {
	next := current
	switch {
	case claim != nil:
		next = *claim
	case changed:
		next = sourceManual
	}
	return &next
}

// validEmail accepts only a bare RFC 5322 address — no display-name forms.
func validEmail(e string) bool {
	a, err := mail.ParseAddress(e)
	if err != nil || a.Address != e {
		return false
	}
	// Addresses are compared lower-cased. A letter outside ASCII that
	// lower-cases into it would make two different addresses the same one.
	for _, r := range e {
		if r > unicode.MaxASCII && unicode.ToLower(r) <= unicode.MaxASCII {
			return false
		}
	}
	return true
}

// resendAt is when a fresh link can be asked for, or nil once it can (#1608):
// the link was minted emailVerifyTTL before it expires, and the window holds
// emailResendAfter past the minting.
func resendAt(u db.User) *time.Time {
	if u.EmailPending == nil || !u.EmailVerifyExpires.Valid {
		return nil
	}
	at := u.EmailVerifyExpires.Time.Add(-(emailVerifyTTL - emailResendAfter))
	if !at.After(time.Now()) {
		return nil
	}
	return &at
}
