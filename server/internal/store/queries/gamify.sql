-- name: AddXpEvent :execrows
-- Idempotent on (user, source, ref): a retried save, a replayed webhook or
-- a second tab reporting the same thing cannot pay twice.
insert into xp_events (user_id, source, amount, ref, at)
values ($1, $2, $3, $4, $5)
on conflict (user_id, source, ref) do nothing;

-- name: AddLoungeXp :one
-- Five full minutes in voice (docs/SPEC.md XP sources). Pays the block's XP
-- up to what is left of the day's cap, then records it at 0 — lounge hours
-- keep counting toward Lounge Lizard after the XP stops. No row for a minute
-- already paid.
insert into xp_events (user_id, source, amount, ref, at)
select sqlc.arg(user_id), 'lounge',
    least(sqlc.arg(xp)::int, greatest(0, sqlc.arg(daily_cap)::int - coalesce((
        select sum(x.amount) from xp_events x
        where x.user_id = sqlc.arg(user_id) and x.source = 'lounge' and x.at >= sqlc.arg(day_start)
    ), 0)))::int,
    sqlc.arg(ref), sqlc.arg(happened_at)
on conflict (user_id, source, ref) do nothing
returning amount;

-- name: XpBySource :many
-- What each source paid, and how many rows it left — the trophy case reads
-- the sums, achievements count the rows.
select source, coalesce(sum(amount), 0)::bigint as amount, count(*)::bigint as n
from xp_events
where user_id = $1
group by source;

-- name: ListUserAchievements :many
select key, earned_at from achievements where user_id = $1 order by earned_at;

-- name: AwardAchievement :execrows
insert into achievements (user_id, key, earned_at)
values ($1, $2, $3)
on conflict (user_id, key) do nothing;

-- name: UserRideTally :one
-- The trophy case's ride numbers: how many, how much energy, how much XP.
select count(*)::bigint as rides,
       coalesce(sum(kj), 0)::bigint as kj,
       coalesce(sum(xp), 0)::bigint as xp
from rides where user_id = $1;

-- name: ListUserRideTimes :many
-- Start and length only: Sunrise Club and Night Shift count clock times.
select started_at, seconds from rides
where user_id = $1
order by started_at desc
limit 5000;

-- name: UserMedalTally :many
select kind, count(*)::bigint as n from medals where user_id = $1 group by kind;

-- SharesChannelOrFriends moved to riders.sql (#2298): it is ADR-0024's audience
-- for a rider's whole page, not the trophy case's own rule, and it is asked
-- by both routes that serve that audience.
