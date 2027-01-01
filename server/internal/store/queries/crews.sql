-- The crew (ADR-0038, #1106; amended #1236). Crew membership is a row in
-- crew_roles — member, admin or banned — written by the crew's door (JoinCrew)
-- and read by everything else. The owner is crews.owner_id and holds no row.
--
-- No `*` on crews (#2733): sqlc expands it into the generated SQL, so a
-- column stays named in a release's binary for as long as any `*` read it,
-- and a later drop breaks the rollback to that release. The four reads below
-- list their columns, which is how `cheers` could leave (#2784, then #2733's
-- drop); a column added to crews is added to them by hand.

-- name: CreateCrew :one
-- Founded by its first owner (#1928): what "your own crew" means after a
-- hand-over, when a rider may own more than one.
insert into crews (name, owner_id, code, founded_by) values ($1, $2, $3, $2)
returning id, name, icon, owner_id, created_at, code, image_mime, image, image_set_at,
       renamed_at, founded_by, board_enabled, listed, ics_token;

-- name: FoundCrew :one
-- A crew a rider starts by name (#2480). The name is a person's from the
-- first moment, so the day-one naming step (#1151) never opens for it.
insert into crews (name, owner_id, code, founded_by, renamed_at)
values ($1, $2, $3, $2, now())
returning id, name, icon, owner_id, created_at, code, image_mime, image, image_set_at,
       renamed_at, founded_by, board_enabled, listed, ics_token;

-- name: CountFoundedCrews :one
-- docs/SPEC.md's founding cap counts the crews a rider founded AND still
-- owns: deleting one or handing it on frees the slot.
select count(*) from crews where founded_by = $1 and owner_id = $1;

-- name: GetCrewByCode :one
-- The crew's door (#1236). A code is a secret: the caller learns the crew it
-- names and nothing about codes that do not exist.
select id, name, icon, owner_id, created_at, code, (image_set_at is not null)::boolean as has_image, (renamed_at is not null)::boolean as named, board_enabled from crews where code = $1;

-- name: JoinCrew :exec
-- Stored membership (ADR-0038 amended, #1236). A banned or admin row wins the
-- conflict: joining never lifts a ban and never demotes an admin. on_board is
-- what the door said (#2820): on behind a door that named the board, off
-- behind one that said joining shows nobody your numbers — turning the board
-- on later must not enrol everyone who walked in under that promise.
insert into crew_roles (crew_id, user_id, role, on_board)
select c.id, sqlc.arg(user_id), 'member', c.board_enabled from crews c where c.id = sqlc.arg(crew_id)
on conflict (crew_id, user_id) do nothing;

-- name: LeaveCrewRole :exec
-- Leaving takes the member or admin row, never a ban.
delete from crew_roles where crew_id = $1 and user_id = $2 and role <> 'banned';

-- name: CountCrewMembers :one
-- The owner, plus every member and admin — never the owner twice: a stray
-- member row for the owner (#1671) is skipped here as ListCrewPeople skips
-- it, or the door said one more than the roster showed (#1932).
select 1 + count(*) from crew_roles
where crew_id = $1 and role in ('member', 'admin')
  and user_id <> (select owner_id from crews where id = $1);

-- name: GetCrew :one
-- Everything but the image bytes (#1237): GetCrewImage serves those.
select id, name, icon, owner_id, created_at, code, (image_set_at is not null)::boolean as has_image, (renamed_at is not null)::boolean as named, board_enabled, listed, ics_token from crews where id = $1;

-- name: SetCrewRole :exec
-- Admin, member or banned. The owner is crews.owner_id and cannot be expressed here,
-- which is what makes them un-removable (ADR-0038, second amendment). A row
-- this inserts never came through the door — a pre-emptive ban, or a former
-- owner who never set a switch — so it starts off the board (#2820).
insert into crew_roles (crew_id, user_id, role, on_board) values ($1, $2, $3, false)
on conflict (crew_id, user_id) do update set role = excluded.role, set_at = now();

-- name: SetCrewBoard :exec
-- The weekly board's switch (ADR-0036 as amended by ADR-0058): off until the
-- crew's owner or an admin turns it on, and the door says which it is.
update crews set board_enabled = $2 where id = $1;

-- name: SetCrewListed :exec
-- In the public directory (ADR-0039 as amended by ADR-0058, #2445): off until
-- the crew's owner or an admin lists it.
update crews set listed = $2 where id = $1;

-- name: GetCrewPrefs :one
-- The caller's own switches on their crew membership (#2432). No row is an
-- owner who never set one: the global opt-in still decides their mail, and
-- nobody is on a board they never said yes to — the narrow side.
select coalesce(bool_or(notify), true)::boolean as notify,
       coalesce(bool_or(on_board), false)::boolean as on_board
from crew_roles where crew_id = $1 and user_id = $2 and role <> 'banned';

-- name: SetCrewPrefs :one
-- Keyed on (crew, caller), so setting someone else's switches is not a shape
-- this can take. The insert is the owner's first answer — owner beats the row
-- in CrewRoleOf, so a member row on them changes nothing but these two
-- switches — and a ban is never overwritten.
insert into crew_roles (crew_id, user_id, role, notify, on_board) values ($1, $2, 'member', $3, $4)
on conflict (crew_id, user_id) do update set notify = excluded.notify, on_board = excluded.on_board
where crew_roles.role <> 'banned'
returning notify, on_board;

-- name: LeaveCrewChannels :exec
-- The named admissions to the crew's private channels go with the membership,
-- as a room grant did (#1672): left behind, lifting a ban or rejoining by the
-- code handed back channels nobody had named them into again.
delete from channel_members cm using channels c
where c.id = cm.channel_id and c.crew_id = $1 and cm.user_id = $2;

-- name: SettleNewOwnerRow :exec
-- The new owner's row stays, as a plain member (#2432): it carries their
-- notify and on_board, and deleting it put a rider who had left the board back
-- on it at the default. Owner beats the row everywhere it is read, and a
-- banned or admin word on it would only mislead the next reader.
update crew_roles set role = 'member', set_at = now() where crew_id = $1 and user_id = $2;

-- name: TransferCrew :exec
-- Ownership transfers, deliberately and on account deletion (ADR-0038, second
-- amendment). crews.owner_id is ON DELETE RESTRICT, so the purge path MUST run
-- this before deleting a user or the deletion fails loudly — which is the
-- intended behaviour, not a bug to work around.
--
-- Always through makeOwner in Go, never alone: the new owner's crew_roles row
-- has to go with it (#1212). Owner beats every role in CrewRoleOf, but a
-- query that reads crew_roles alone does not ask who owns the crew, so a
-- banned row left on an owner reads as a ban there.
update crews set owner_id = $2 where id = $1;

-- name: UpdateCrew :one
-- A changed name is a person naming the crew; an icon pick with the same name
-- is not (audit 2026-09-09).
update crews set name = $2, icon = $3,
       renamed_at = case when name <> $2 then now() else renamed_at end
where id = $1
returning id, name, icon, owner_id, created_at, code, image_mime, image, image_set_at,
       renamed_at, founded_by, board_enabled, listed, ics_token;

-- name: SetCrewCode :exec
-- A new invite (#1930): the old code, and every link carrying it, stops
-- working the moment this commits. The unique index is the collision check.
update crews set code = $2 where id = $1;

-- name: SetCrewImage :exec
update crews set image_mime = $2, image = $3, image_set_at = now() where id = $1;

-- name: ClearCrewImage :exec
update crews set image_mime = null, image = null, image_set_at = null where id = $1;

-- name: GetCrewImage :one
-- The blob alone: GetCrew selects * and every crew read would otherwise carry
-- up to 2 MB it never shows.
select image_mime, image, image_set_at from crews where id = $1 and image is not null;

-- name: ListCrewsOwnedBy :many
select id, name, icon, owner_id, created_at, code, image_mime, image, image_set_at,
       renamed_at, founded_by, board_enabled, listed, ics_token
from crews where owner_id = $1 order by created_at;

-- name: DeleteCrew :exec
delete from crews where id = $1;

-- name: LockCrew :exec
-- The crew's write lock, held for the length of a transaction (#2079): what
-- serialises two plans racing for the crew's last slot under the planned
-- session ceiling. Lock order in this app is USERS BEFORE CREWS.
select 1 from crews where id = $1 for update;

-- name: CrewRoleOf :one
-- One word for what a person is to a crew. Owner beats everything (they
-- cannot be banned — ADR-0038's second amendment); every other word is the
-- row (#1236: membership is stored, not derived from the rooms).
select case
    when c.owner_id = sqlc.arg(user_id) then 'owner'
    else coalesce((select cr.role from crew_roles cr
                   where cr.crew_id = c.id and cr.user_id = sqlc.arg(user_id)), '')
end::text
from crews c where c.id = sqlc.arg(crew_id);

-- name: ListCrewRoles :many
select * from crew_roles where crew_id = $1;

-- name: ListCrewPeople :many
-- The crew's people (#1236: the owner plus every member and admin row).
--
-- Person-visibility follows the channels the VIEWER may enter (#1135, as
-- ADR-0058 and #2465 re-keyed it from rooms): a plain member sees the
-- crew-mates they share an enterable channel with (and themselves); the
-- owner and admins act on people by id, so for them `everyone` is true and
-- the list is the whole crew.
--
-- The crew's OWNER is named to everyone in it, whatever channels they share
-- (#1255): an owner is whose crew it is, and every hand-over and the Leave
-- that says "hand it to someone first" is about them. A roster that cannot
-- name them reads as broken.
with people as (
    select c.owner_id as user_id, c.created_at as since from crews c where c.id = sqlc.arg(crew_id)
    union all
    select cr.user_id, coalesce(cr.joined_at, cr.set_at) from crew_roles cr
    where cr.crew_id = sqlc.arg(crew_id) and cr.role in ('member', 'admin')
      -- A stray member row for the owner (a listed-room join wrote one, #1671)
      -- must not list them twice: the page keys its list by id.
      and cr.user_id <> (select o.owner_id from crews o where o.id = sqlc.arg(crew_id))
)
select u.id, u.display_name, u.avatar_url, p.since::timestamptz as since,
    -- The status goes where the name goes (ADR-0060).
    u.status_emoji, u.status_emoji_id, u.status_text, u.status_expires_at,
    -- Presence is a crew's to see (WATTROOM.md): the same gate as the row.
    u.last_active_at,
    -- The level goes where the face goes (#253), as in the friends list.
    user_total_xp(u.id)::bigint as total_xp
from people p
join users u on u.id = p.user_id
where sqlc.arg(everyone)::boolean
   or u.id = sqlc.arg(viewer)
   or u.id = (select o.owner_id from crews o where o.id = sqlc.arg(crew_id))
   or exists (select 1 from channels c
              join visible_channels mine on mine.channel_id = c.id and mine.user_id = sqlc.arg(viewer)
              join visible_channels theirs on theirs.channel_id = c.id and theirs.user_id = u.id
              where c.crew_id = sqlc.arg(crew_id))
order by since
limit 1000; -- an engineering bound (#1416): a crew is a training circle, not a forum

-- name: ListCrewBanned :many
select u.id, u.display_name, u.avatar_url, cr.set_at
from crew_roles cr
join users u on u.id = cr.user_id
where cr.crew_id = $1 and cr.role = 'banned'
order by cr.set_at;

-- name: ListCrewsFor :many
-- Every crew you are in (#1476), for the sidebar.
select c.id, c.name, c.icon,
       (c.image_set_at is not null)::boolean as has_image,
       coalesce(c.code, '')::text as code,
       (c.renamed_at is not null)::boolean as named,
       (c.owner_id = sqlc.arg(user_id))::boolean as owned,
       -- founded_by is NULL once the founder deleted their account (#2815).
       coalesce(c.founded_by = sqlc.arg(user_id), false)::boolean as founded,
       exists (select 1 from crew_roles cr
               where cr.crew_id = c.id and cr.user_id = sqlc.arg(user_id) and cr.role = 'admin')::boolean as admin,
       -- DeleteCrewIfEmpty's predicate one step early, so each confirm says
       -- the crew goes before the button rather than it vanishing after
       -- (#2079, #2837). Change one and change the others. Deleting the
       -- owner's one channel takes a crew nobody else is in...
       (c.owner_id = sqlc.arg(user_id)
        and (select count(*) from channels ch where ch.crew_id = c.id) = 1
        and not exists (select 1 from crew_roles cr
                        where cr.crew_id = c.id and cr.role in ('member', 'admin')
                          and cr.user_id <> c.owner_id))::boolean as goes_with_channel,
       -- ...and a member leaving takes a crew with no channel whose only
       -- other person is its owner.
       (c.owner_id <> sqlc.arg(user_id)
        and not exists (select 1 from channels ch where ch.crew_id = c.id)
        and not exists (select 1 from crew_roles cr
                        where cr.crew_id = c.id and cr.role in ('member', 'admin')
                          and cr.user_id <> c.owner_id and cr.user_id <> sqlc.arg(user_id)))::boolean as last_out
from crews c
where c.owner_id = sqlc.arg(user_id)
   or exists (select 1 from crew_roles cr
              where cr.crew_id = c.id and cr.user_id = sqlc.arg(user_id) and cr.role in ('member', 'admin'))
order by c.created_at
limit 100; -- an engineering bound (#1416): a rider is in a handful of crews

-- name: DeleteCrewIfEmpty :execrows
-- A crew with nothing left in it goes (#1935, #2079, #2837): no channel —
-- its channels and their history are what it holds (ADR-0058, #2502) — and
-- nobody in it but its owner. Without it a founder whose crew nobody joined,
-- or everybody left, could neither leave it, hand it on nor delete it, and it
-- held one of their founding slots for good. Called in the transaction that
-- deletes a channel and in the one that leaves a crew; a ban does not sweep
-- (#2079: an owner's moderation click must not destroy the crew).
--
-- One statement, not a read the caller acts on: the predicate is tested at
-- the moment of the delete, so a channel made a millisecond earlier keeps
-- the crew. A `banned` row is not somebody in the crew, and the owner's own
-- row is their switches (SetCrewPrefs, #2493). ListCrewsFor's
-- goes_with_channel and last_out are this, one step early.
delete from crews c where c.id = sqlc.arg(crew_id)
  and not exists (select 1 from channels ch where ch.crew_id = c.id)
  and not exists (select 1 from crew_roles cr
                  where cr.crew_id = c.id and cr.role in ('member', 'admin')
                    and cr.user_id <> c.owner_id);

-- name: PickCrewSuccessor :one
-- docs/SPEC.md's succession rule: the longest-standing admin, else the
-- longest-standing member (#1236: the rows, not the rooms); never the
-- departing owner, never anyone the crew banned. No row means nobody is left
-- and the crew is deleted rather than left ownerless.
select cr.user_id
from crew_roles cr
where cr.crew_id = sqlc.arg(crew_id) and cr.user_id <> sqlc.arg(departing) and cr.role in ('admin', 'member')
order by (cr.role = 'admin') desc, coalesce(cr.joined_at, cr.set_at)
limit 1;

-- name: ListListedCrews :many
-- The opt-in public directory (ADR-0039 as amended by ADR-0058, #2445): every
-- crew whose admins chose to be findable, and NOTHING ELSE ABOUT THEM — a
-- name, a mark and a link. The link is the code, because the door is the only
-- way in and a listing opens it (#2245); the image is the mark the door
-- already shows whoever holds that code. No member count, no activity, no
-- owner: ListListedRooms' reasoning, word for word, and adding a column here
-- is still a decision.
select name, icon, code, (image_set_at is not null)::boolean as has_image
from crews
where listed and code is not null
order by name asc, code asc
limit sqlc.arg(lim) offset sqlc.arg(off);

-- name: GetCrewCardByCode :one
-- What a shared /c/{code} link unfurls to (#2445): the door's own answer —
-- name and picture — for whoever holds the code, crawler included.
select name, image from crews where code = $1;

-- name: CrewRoomMemory :one
-- What the crew's room remembers: how many sessions it has ridden together and
-- how many medals it has won. Counts only: no rider, ride or number reaches
-- this. A session is counted from its rides, because recaps are pruned at 90
-- days and a room remembers longer.
select (select count(distinct r.session_id) from rides r
         where r.crew_id = c.id and r.session_id is not null)::bigint as sessions,
       (select count(*) from medals m where m.crew_id = c.id)::bigint as medals
from crews c
where c.id = $1;

-- name: ListCrewSightings :many
select kind, seen_at from crew_sightings where crew_id = $1 order by seen_at;

-- name: AddCrewSighting :execrows
-- The first time counts: seeing it again changes nothing.
insert into crew_sightings (crew_id, kind) values ($1, $2)
on conflict do nothing;

-- name: ListCrewRoomItems :many
select item from crew_room_items where crew_id = $1 order by bought_at;

-- name: CrewOwnsRoomItem :one
select exists (select 1 from crew_room_items where crew_id = $1 and item = $2);

-- name: AddCrewRoomItem :exec
insert into crew_room_items (crew_id, item, bought_by) values ($1, $2, $3);

-- name: CrewRoomPicks :one
select picks from crew_rooms where crew_id = $1;

-- name: SetCrewRoomPicks :exec
insert into crew_rooms (crew_id, picks) values ($1, $2)
on conflict (crew_id) do update set picks = excluded.picks;

-- name: CrewBoardMetres :one
-- The crew's km stone (lounge.md): metres ridden in the crew's sessions by
-- the members whose weekly-board switch is on, the one consent this crew
-- number rests on. Nobody else's rides count.
select coalesce(sum(r.distance_m), 0)::bigint
from rides r
join crew_roles cr on cr.crew_id = r.crew_id and cr.user_id = r.user_id
where r.crew_id = $1
  and cr.role in ('member', 'admin')
  and cr.on_board;

-- name: CrewArcadeBests :many
-- Each rider's best ever at each game, the first time they reached it
-- winning a tie, by the name the crew knows them by. The handler keeps five.
select distinct on (s.game, s.user_id)
    s.game, s.user_id, u.display_name, s.score, s.set_at
from crew_arcade_scores s
join users u on u.id = s.user_id
where s.crew_id = $1
order by s.game, s.user_id, s.score desc, s.set_at;

-- name: CrewArcadeSince :many
-- Every rider's day at every game since a day: today's board and the week's cup.
select s.game, s.user_id, u.display_name, s.day, s.score, s.set_at
from crew_arcade_scores s
join users u on u.id = s.user_id
where s.crew_id = $1 and s.day >= sqlc.arg(since)::date;

-- name: CrewToeggeliTotals :many
-- Töggeli's all-time board: every match each rider won at the crew's tables.
select s.user_id, u.display_name, sum(s.score)::int as wins, max(s.set_at)::timestamptz as set_at
from crew_arcade_scores s
join users u on u.id = s.user_id
where s.crew_id = $1 and s.game = 'toeggeli'
group by s.user_id, u.display_name;

-- name: AddCrewToeggeliWin :one
-- A match won at a voice channel's table, on its crew's board for the day.
insert into crew_arcade_scores (crew_id, game, user_id, day, score)
select ch.crew_id, 'toeggeli', sqlc.arg(user_id)::uuid, sqlc.arg(day)::date, 1
from channels ch
where ch.id = sqlc.arg(channel_id)
on conflict (crew_id, game, day, user_id) do update
    set score = crew_arcade_scores.score + 1, set_at = now()
returning crew_id;

-- name: SaveCrewArcadeScore :exec
-- A rider's run on a day: only a better score of theirs moves the row.
insert into crew_arcade_scores (crew_id, game, user_id, day, score)
values ($1, $2, $3, sqlc.arg(day)::date, $4)
on conflict (crew_id, game, day, user_id) do update
    set score = excluded.score, set_at = now()
    where excluded.score > crew_arcade_scores.score;
