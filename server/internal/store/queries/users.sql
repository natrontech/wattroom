-- name: CreateUser :one
-- email_required is true for every account created from #781 on: a new rider
-- verifies an address, an existing one is only asked.
--
-- Both sources are 'default' here and nowhere else (#1484): the FTP and weight
-- the caller passes are the app's opening guess, not the rider's answer, and
-- everything downstream — the first-run step, Home's label — reads that word
-- rather than re-deriving it from "is it still 200".
--
-- id is null, and so random, for every real account. Only a dev rider passes
-- one (#3992), derived from its name, so a fresh database seats the same
-- riders in the same roster order; two racing sign-ins share the one row.
insert into users (id, display_name, avatar_url, ftp_watts, weight_kg, email_required,
                   ftp_source, weight_source)
values (coalesce(sqlc.narg(id)::uuid, gen_random_uuid()), sqlc.arg(display_name),
        sqlc.narg(avatar_url), sqlc.arg(ftp_watts), sqlc.arg(weight_kg), true, 'default', 'default')
on conflict (id) do update set id = excluded.id
returning *;

-- name: GetUser :one
select * from users where id = $1;

-- name: UpdateUserProfile :one
-- Never `email`: the address moves in VerifyEmail and leaves in
-- ClearUserEmail. Writing it back from the handler's snapshot let a confirm
-- click landing mid-save be overwritten by the old address, with
-- email_verified_at still set (#824).
--
-- The two sources travel with the two numbers (#1484). The handler decides the
-- word — a rider answering the ask, a ramp test, or the value simply not
-- having changed — so this statement only stores it.
--
-- The weight's two dates (#3169) are decided here, against the row as it
-- stood: a changed weight moves both, and a claimed one — the rider answering
-- for it, the commissaire's tap among them — moves the second.
update users
set display_name = $2, ftp_watts = $3, weight_kg = $4, strava_upload = $5,
    notify_planned = $6, lthr = sqlc.narg('lthr')::smallint,
    ftp_source = $7, weight_source = $8,
    weight_changed_at = case when weight_kg <> $4 then now() else weight_changed_at end,
    weight_confirmed_at = case when weight_kg <> $4 or sqlc.arg('weight_claimed')::bool
        then now() else weight_confirmed_at end
where id = $1
returning *;

-- name: UnsubscribePlanned :execrows
update users set notify_planned = false where id = $1 and unsub_token = $2;

-- name: UserTimezone :one
-- The zone a rider's own days are bucketed in (#2063) — nullable, so the
-- caller falls back to UTC (stats.Zone). One column rather than GetUser
-- because this runs per rider on every session save.
select timezone from users where id = $1;

-- name: UpdateUserTimezone :exec
-- Reported by the browser, never typed. Its own statement rather than a field
-- on the profile update, because that one validates a whole form and this is a
-- background write of one value.
update users set timezone = $2 where id = $1;

-- name: GetUserByIcsToken :one
select * from users where ics_token = $1;

-- name: RotateUserIcsToken :one
update users set ics_token = replace(gen_random_uuid()::text, '-', '')
where id = $1 returning ics_token;

-- name: UpdateUserAppearance :one
update users set accent_palette = $2, color_scheme = $3 where id = $1 returning *;

-- name: SetUserFigure :one
-- A save or a skip (#3342): the first answer stamps figure_asked_at and a later
-- one never moves it.
update users set build = $2, height_cm = $3, skin = $4,
    figure_asked_at = coalesce(figure_asked_at, now())
where id = $1 returning *;

-- name: SetUserLoungeLook :one
update users set lounge_look = $2 where id = $1 returning *;

-- name: StartEmailVerification :one
-- Writes the pending address and the token, never `email` — the address only
-- moves across in VerifyEmail. Replaces any verification already in flight.
update users
set email_pending = $2, email_verify_hash = $3, email_verify_expires = $4
where id = $1
returning *;

-- name: UserByEmailVerifyHash :one
-- A read-only peek at the row a confirmation link is about to promote, so the
-- address being replaced can be told it is being replaced (#840). The
-- verification itself is still VerifyEmail's single-use update; this only
-- answers "whose link is this, and what address does the account hold now".
select * from users where email_verify_hash = $1 and email_verify_expires > now();

-- name: VerifyEmail :one
-- Single use and time-bounded: the row that matches is also the row that
-- clears the token, so a replayed link finds nothing.
--
-- The recovery token goes with it (#1822): it was mailed to the address this
-- statement replaces, and a live one left behind would let the previous
-- inbox mint a session on the account long after it stopped being the
-- account's address.
update users
set email = email_pending,
    email_verified_at = now(),
    email_pending = null,
    email_verify_hash = null,
    email_verify_expires = null,
    recover_hash = null,
    recover_expires = null
where email_verify_hash = $1 and email_verify_expires > now()
returning *;

-- name: ClearUserEmail :one
-- Removing the address takes the verification and anything in flight with it
-- — the recovery token included (#1822), which is a live way into the
-- account sitting in an inbox the account no longer claims.
update users
set email = null, email_verified_at = null, email_pending = null,
    email_verify_hash = null, email_verify_expires = null,
    recover_hash = null, recover_expires = null, notify_planned = false
where id = $1
returning *;

-- name: UserByVerifiedEmail :one
-- The account a recovery request is about (#1822). Only a verified address
-- answers: an unverified one is somebody's typo, and `users_email_verified`
-- makes lower(email) unique across the verified ones, so this is at most one
-- row.
select * from users
where lower(email) = lower(@email::text) and email_verified_at is not null;

-- name: StartAccountRecovery :exec
-- Stores the hashed single-use recovery token, replacing any still in flight
-- — the same idiom as StartEmailVerification, on its own pair of columns
-- because the two ceremonies overlap in time and unlock different things.
update users set recover_hash = $2, recover_expires = $3 where id = $1;

-- name: ConsumeAccountRecovery :one
-- Single use and time-bounded, like VerifyEmail: the row that matches is the
-- row that clears the token, so the link that already minted a session mints
-- no second one.
update users
set recover_hash = null, recover_expires = null
where recover_hash = $1 and recover_expires > now()
returning *;

-- name: EmailVerifiedElsewhere :one
select exists (
    select 1 from users
    where lower(email) = lower(@email::text)
      and email_verified_at is not null
      and id <> @user_id
);

-- name: SetUserAvatar :one
-- The picture and the address that reaches it, in one statement (#1353): the
-- bytes land in user_avatars and avatar_url is repointed at them, versioned by
-- set_at so a replaced picture has a new address everywhere at once.
with saved as (
    insert into user_avatars (user_id, mime, image, set_at)
    values ($1, $2, $3, $4)
    on conflict (user_id) do update
        set mime = excluded.mime, image = excluded.image, set_at = excluded.set_at
)
update users set avatar_url = $5 where id = $1
returning *;

-- name: GetUserAvatar :one
select mime, image, set_at from user_avatars where user_id = $1;

-- name: ListProviderAvatars :many
-- The rows still pointing at a sign-in provider's own host (#2078). "Ours" is
-- a path on this origin — one leading slash and not two, because //host/x is
-- a protocol-relative URL that loads from a stranger all the same. A stricter
-- test than 'http%', which would miss both that and a scheme nobody thought
-- of. The backfill converts these; every row it touches leaves this set,
-- whether the picture came back or not.
select id, avatar_url from users
where avatar_url is not null
  and (avatar_url not like '/%' or avatar_url like '//%')
order by id
limit $1;

-- name: ClearProviderAvatarURL :exec
-- Give up on one: the rider gets the initial the app draws for a rider with
-- no picture, rather than a URL that leaks where they are to a host that
-- would not hand the picture over anyway. The not-like guard is what makes it
-- safe beside a concurrent upload — that writes a path on this origin, and
-- this statement will not touch one.
update users set avatar_url = null
where id = $1 and avatar_url is not null
  and (avatar_url not like '/%' or avatar_url like '//%');

-- name: GetUserAvatarSetAt :one
-- Whether a rider has picture bytes of their own, and when they were set —
-- without dragging the bytes along. The mirror asks this on every sign-in
-- (#2078) and the answer for most riders is "yes, so do nothing", so reading
-- the image out to discard it would be a few hundred kB per sign-in for
-- nothing. GetUserAvatar stays for the route that actually serves them.
select set_at from user_avatars where user_id = $1;

-- name: SetUserAvatarURL :exec
-- Point a rider's address at bytes already stored for them, without
-- rewriting the bytes. Guarded to a row that still names somebody else's
-- host, which nothing in the app writes — an upload sets bytes and address in
-- one statement — so this is the belt on a row that somehow held both.
update users set avatar_url = $2
where id = $1 and avatar_url is not null
  and (avatar_url not like '/%' or avatar_url like '//%');

-- name: SetUserHomeCrew :one
-- The crew the sidebar opens in on every device (#2144).
update users set home_crew_id = $2 where id = $1 returning *;

-- name: SetPendingCrewCode :exec
-- The invite a rider was sent to and has not joined (#2144): written by the
-- crew's door, cleared by the join. Null clears.
update users set pending_crew_code = $2 where id = $1;

-- name: PendingCrewInvite :one
-- The invite still waiting on a rider (#2144): the code they were sent to,
-- while it still opens a crew they are not in and they are in no crew at all
-- — a rider with a crew has somewhere to be, and a rotated code opens nothing.
-- No row means no invite.
select c.code::text as code
from users u
join crews c on c.code = u.pending_crew_code
where u.id = $1
  and c.owner_id <> u.id
  and not exists (select 1 from crew_roles cr where cr.crew_id = c.id and cr.user_id = u.id)
  and not exists (select 1 from crews o where o.owner_id = u.id)
  and not exists (select 1 from crew_roles cr where cr.user_id = u.id and cr.role in ('member', 'admin'));

-- name: SetUserCheers :one
-- The rider's own reaction set (#2722), space-joined; '' is the base set.
update users set cheers = $2 where id = $1 returning *;

-- name: TouchLastActive :exec
-- The riders holding a lobby socket right now, stamped in five-minute steps
-- (docs/spec/crew.md): "active 5 min ago" is as close as anyone reads it.
-- A row already in this step is left alone, so a once-a-minute sweep
-- rewrites each online rider once every five minutes.
update users set last_active_at = date_bin('5 minutes', now(), timestamptz '2000-01-01')
where id = any(sqlc.arg(ids)::uuid[])
  and (last_active_at is null
       or last_active_at < date_bin('5 minutes', now(), timestamptz '2000-01-01'));

-- name: SetVerifiedEmail :one
-- The address an emailed sign-in code just proved (email_code.go). Only for
-- the account that code made a moment ago, which has no address yet; the
-- unique index on verified addresses is what refuses a second account racing
-- for the same one.
update users set email = @email::text, email_verified_at = now()
where id = @id
returning *;
