-- name: CreateRoute :one
insert into routes (
    owner_id, src, name, gen_name, road, road_hash, length_m, gain_m,
    climbs, ele_source, geom_sealed, key_version, road_sealed, loop
)
values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
returning id, created_at;

-- name: ListOwnerRoutes :many
-- The owner's list (#3024): summary columns only — the road and the sealed
-- place stay cold until one route is opened. With them, how the owner has
-- ridden each road (#3683), read in this one query on rides_user_route_key:
-- their own rides of its key (a re-import counts, ADR-0068), the latest, and
-- where the latest ridden alone began and how far it went.
select r.id, r.src, r.name, r.gen_name, r.length_m, r.gain_m, r.climbs,
       (r.geom_sealed is not null)::boolean as has_place, r.created_at,
       ridden.rides::integer as rides,
       ridden.last_ridden_at::timestamptz as last_ridden_at,
       alone.from_m as last_alone_from_m,
       alone.distance_m as last_alone_distance_m
from routes r
cross join lateral (
    select count(*) as rides, max(started_at) as last_ridden_at
    from rides where user_id = r.owner_id and route_key = r.road_hash
) ridden
left join lateral (
    select from_m, distance_m from rides
    where user_id = r.owner_id and route_key = r.road_hash and session_id is null
    order by started_at desc
    limit 1
) alone on true
where r.owner_id = $1
order by r.created_at desc, r.id desc;

-- name: GetOwnerRoute :one
-- One route, the owner's only: someone else's reads as absent.
select id, src, name, gen_name, road, road_hash, length_m, gain_m, climbs,
       ele_source, (geom_sealed is not null)::boolean as has_place, created_at,
       road_sealed, key_version, loop
from routes
where id = $1 and owner_id = $2;

-- name: GetOwnerRoutePlace :one
-- The sealed place, for its owner alone (ADR-0063) — and for nobody else,
-- which the where clause says rather than a caller remembering to.
select src, geom_sealed, key_version, length_m from routes where id = $1 and owner_id = $2;

-- name: RenameRoute :execrows
update routes set name = $3 where id = $1 and owner_id = $2;

-- name: DeleteRoute :execrows
delete from routes where id = $1 and owner_id = $2;

-- name: ListRoutesSealedUnder :many
-- The re-seal's read: a batch of rows sealed under one key version.
select id, geom_sealed, road_sealed from routes
where key_version = $1
order by id
limit $2;

-- name: ResealRoute :execrows
-- Only while the row still carries the version it was read under, so a
-- concurrent re-seal cannot overwrite a newer seal with an older one.
update routes set geom_sealed = sqlc.arg(geom_sealed), road_sealed = sqlc.narg(road_sealed),
       key_version = sqlc.arg(new_version)
where id = sqlc.arg(id) and key_version = sqlc.arg(old_version);

-- name: ExportUserRoutes :many
-- Every route the rider stored, for the export (ADR-0053): the road and the
-- sealed place with it, since the GPX is built from both. Bounded like every
-- category a rider runs up a row at a time. Each route carries the answers
-- its owner gave crews listed in the directory (#3569), by the crew's name
-- as it is now.
select id, src, name, gen_name, road, length_m, gain_m, climbs, ele_source,
       geom_sealed, key_version, created_at, road_sealed,
       coalesce((select jsonb_agg(jsonb_build_object(
                     'crewId', a.crew_id, 'crew', c.name, 'shared', a.shared, 'decidedAt', a.decided_at)
                     order by a.decided_at)
                 from route_crew_consents a join crews c on c.id = a.crew_id
                 where a.route_id = routes.id), '[]'::jsonb)::jsonb as crew_answers
from routes
where routes.owner_id = sqlc.arg(user_id)
order by routes.created_at
limit sqlc.arg(lim);

-- name: GetRouteRoad :one
-- A route's road, its source and whose it is (#3051): what a workout read
-- cuts to its reader. Deliberately not owner-scoped — the cut is the
-- audience rule, and routes.Attacher is the one place that applies it.
select owner_id, src, road, road_sealed, key_version, road_hash, length_m, loop from routes where id = $1;

-- name: GetRouteGenName :one
-- The name a route goes out under beyond its owner (#3055, ADR-0063): the
-- generated one, never the owner's rename.
select gen_name from routes where id = $1;

-- name: ListRoutesWithRoadInTheClear :many
-- The boot's sealing of roads stored before #3511, a page at a time by id:
-- every row with nothing sealed yet. ponytail: a keyless server's rows never
-- leave this list, so each boot reads them again and finds them already
-- bare; a marker column is the upgrade once that read shows at boot.
select id, road, key_version from routes
where road_sealed is null and id > sqlc.arg(after)::uuid
order by id
limit sqlc.arg(lim);

-- name: SealRouteRoad :execrows
-- One row's road sealed and stripped, only while it is still as it was read:
-- nothing sealed yet, under the same key version.
update routes set road = sqlc.arg(road), road_sealed = sqlc.narg(road_sealed)
where id = sqlc.arg(id) and road_sealed is null
  and key_version is not distinct from sqlc.narg(key_version);

-- name: RouteAudienceCrews :many
-- The crews through which a rider may read a route that is not theirs (#3096):
-- one of their crews whose unstarted plan carries it, or one whose channel —
-- one they may enter — is riding it right now (the hub names those). Each with
-- whether it is listed in the directory and what the owner answered for it.
-- A plan opens it only as the calendar shows it (ListCrewUpcoming): until 30
-- minutes past its start, in a channel the viewer may enter, and while its
-- planner is still in the crew (#4150).
select c.id, c.listed, a.shared as consent
from crews c
left join route_crew_consents a on a.route_id = sqlc.arg(route_id) and a.crew_id = c.id
where (
    exists (select 1 from scheduled_sessions s
            where s.crew_id = c.id and s.route_id = sqlc.arg(route_id) and s.started_at is null
              and s.starts_at > now() - interval '30 minutes'
              and (s.channel_id is null
                   or exists (select 1 from visible_channels v where v.channel_id = s.channel_id and v.user_id = sqlc.arg(viewer)))
              and (s.created_by = c.owner_id
                   or exists (select 1 from crew_roles pr
                              where pr.crew_id = c.id and pr.user_id = s.created_by and pr.role in ('member', 'admin'))))
    and (c.owner_id = sqlc.arg(viewer)
         or exists (select 1 from crew_roles cr
                    where cr.crew_id = c.id and cr.user_id = sqlc.arg(viewer) and cr.role in ('member', 'admin')))
) or exists (
    select 1 from channels ch
    join visible_channels v on v.channel_id = ch.id and v.user_id = sqlc.arg(viewer)
    where ch.crew_id = c.id and ch.id = any(sqlc.arg(riding)::uuid[])
) or (
    -- A crew session riding it (docs/SESSIONS.md), to the crew's members.
    c.id = any(sqlc.arg(riding_crews)::uuid[])
    and (c.owner_id = sqlc.arg(viewer)
         or exists (select 1 from crew_roles cr
                    where cr.crew_id = c.id and cr.user_id = sqlc.arg(viewer) and cr.role in ('member', 'admin')))
);

-- name: SetRouteCrewConsent :exec
-- The owner's answer for one crew; a later answer replaces it.
insert into route_crew_consents (route_id, crew_id, shared)
values ($1, $2, $3)
on conflict (route_id, crew_id) do update set shared = excluded.shared, decided_at = now();

-- name: CrewRouteAsk :one
-- What a pick or a plan into a crew needs from a route's owner (#4149,
-- ADR-0063 "A listed crew asks first"): the crew's name, whether it is listed
-- in the directory, and whether the owner has said yes for this route.
select c.name, c.listed, coalesce(a.shared, false)::boolean as shared
from crews c
left join route_crew_consents a on a.route_id = sqlc.arg(route_id) and a.crew_id = c.id
where c.id = sqlc.arg(crew_id);

-- name: GetRoutePlace :one
-- A route's sealed place and length by id alone (#3096): for the crew tier of
-- /shape, which cuts it to the span between the anchors. Not owner-scoped —
-- routes.Service's audience is the rule, and the only caller asks it first.
select owner_id, src, geom_sealed, key_version, length_m from routes where id = $1;

-- name: CountUserRoutes :one
-- The routes one rider keeps, against docs/SPEC.md's shelf ceiling (#3416):
-- read under their row lock in the transaction that inserts.
select count(*)::integer from routes where owner_id = $1;

-- name: ListRouteAttempts :many
-- A rider's rides of one road (#3033), newest first: every ride saved
-- against the road's key — a re-import of the same road counts (ADR-0068) —
-- and only the rider's own, so nobody else's ride is ever an attempt or a
-- ghost. A page of the latest.
select id, started_at, seconds, distance_m, climbed_m, from_m, ride_mode,
       timeable, (session_id is not null)::boolean as together, road_h
from rides
where user_id = $1 and route_key = $2
order by started_at desc
limit 100;

-- name: ListTimedRouteSamples :many
-- The per-second records of a rider's timeable rides of one road (#3033),
-- for its per-climb bests and the ghost's (#4193): the page
-- ListRouteAttempts reads, their own only.
select id, samples
from rides
where user_id = $1 and route_key = $2 and timeable
order by started_at desc
limit 100;

-- name: GetOwnRideSamples :one
-- One of the rider's own rides' per-second record, the ghost's (#3033).
select samples from rides where id = $1 and user_id = $2;

-- name: RouteStored :one
-- Whether a route is still stored, for a session ride that names it (#3722):
-- its owner may have deleted it between the ride and its save, and a ride
-- naming a gone route would fail the whole session's save on its key.
select exists(select 1 from routes where id = $1);

-- name: ListRoutesToStraighten :many
-- The boot's rebuild of a route's turns from its own line (#4383), a page at
-- a time by id: every row under this server's key whose turns predate rule
-- turns_v.
select id, geom_sealed, road_sealed from routes
where key_version = sqlc.arg(key_version)
  and geom_sealed is not null and road_sealed is not null
  and (turns_v is null or turns_v < sqlc.arg(turns_v)::smallint)
  and id > sqlc.arg(after)::uuid
order by id
limit sqlc.arg(lim);

-- name: StraightenRoute :execrows
-- One row's whole road with its turns rebuilt, only while it is still sealed
-- under the key it was read under. road keeps no turns, and road_hash, the
-- identity ghosts and times match on, stays: the heights are the same.
update routes set road_sealed = sqlc.arg(road_sealed), turns_v = sqlc.arg(turns_v)::smallint
where id = sqlc.arg(id) and key_version = sqlc.arg(key_version);
