-- Web Push subscriptions (internal/push): a browser's endpoint and keys, and
-- the kinds it opted into.

-- name: UpsertPushSubscription :one
-- The endpoint is the browser: subscribing again, from this rider or after a
-- sign-in as another on the same browser, rewrites the row it already has.
insert into push_subscriptions (user_id, endpoint, p256dh, auth, kinds)
values ($1, $2, $3, $4, $5)
on conflict (endpoint) do update
set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    kinds = excluded.kinds, updated_at = now()
returning id;

-- name: PrunePushSubscriptions :exec
-- A rider's browsers beyond the newest few: a subscription a browser forgot
-- without telling anyone is otherwise kept until its first push fails.
delete from push_subscriptions p
where p.user_id = $1
  and p.id not in (
      select k.id from push_subscriptions k where k.user_id = $1
      order by k.updated_at desc limit sqlc.arg(keep)::int
  );

-- name: DeletePushSubscription :exec
delete from push_subscriptions where user_id = $1 and endpoint = $2;

-- name: DeletePushEndpoint :exec
-- The push service said the browser is gone (404, 410).
delete from push_subscriptions where endpoint = $1;

-- name: ListPushSubscriptions :many
-- Where one rider is told about one kind of thing.
select endpoint, p256dh, auth from push_subscriptions
where user_id = $1 and sqlc.arg(kind)::text = any(kinds);

-- name: ListPushChannelAudience :many
-- Who is told a call started in a voice channel: everyone who may enter it
-- (visible_channels) and opted into calls, except whoever started it.
select s.user_id, s.endpoint, s.p256dh, s.auth
from push_subscriptions s
join visible_channels v on v.user_id = s.user_id and v.channel_id = sqlc.arg(channel_id)
where 'call' = any(s.kinds) and s.user_id <> sqlc.arg(actor);

-- name: GetPushChannel :one
-- What a call notification names: the voice channel and its crew.
select c.crew_id, c.name, cw.name as crew_name
from channels c join crews cw on cw.id = c.crew_id
where c.id = $1 and c.kind = 'voice';

-- name: ClaimSessionsToPush :many
-- ClaimSessionsToRemind for the ten-minute push: the claim is the update,
-- so no session is pushed twice, and one that began while the server was
-- down is never pushed late.
update scheduled_sessions
set push_reminded_at = now()
where id in (
    select id from scheduled_sessions
    where push_reminded_at is null
      and started_at is null
      and starts_at > now()
      and starts_at <= now() + interval '10 minutes'
    order by starts_at
    limit 100
)
returning id, crew_id, channel_id, created_by, starts_at;

-- name: ListPushSessionAudience :many
-- Who is told a planned session starts soon: whoever planned it and whoever
-- said they are going, while they still belong to the crew and may enter its
-- channel, and opted into sessions.
with members as (
    select cw.owner_id as user_id from crews cw where cw.id = sqlc.arg(crew_id)
    union
    select cr.user_id from crew_roles cr
    where cr.crew_id = sqlc.arg(crew_id) and cr.role in ('member', 'admin')
),
riders as (
    select sqlc.arg(created_by)::uuid as user_id
    union
    select r.user_id from session_rsvps r
    where r.session_id = sqlc.arg(session_id) and r.going
)
select s.user_id, s.endpoint, s.p256dh, s.auth
from riders x
join members m on m.user_id = x.user_id
join push_subscriptions s on s.user_id = x.user_id
where 'session' = any(s.kinds)
  and (sqlc.narg(channel_id)::uuid is null
       or exists (select 1 from visible_channels v
                  where v.channel_id = sqlc.narg(channel_id)::uuid and v.user_id = x.user_id));

-- name: GetCrewName :one
select name from crews where id = $1;
