-- name: SendDm :one
-- The friendship row IS the permission (ADR-0012 amended): no accepted
-- friendship, no insert — the caller reads zero rows back and refuses.
insert into dm_messages (sender_id, recipient_id, text, image_id, expires_at)
select $1, $2, $3, $4, sqlc.narg(expires_at)::timestamptz
where exists (
    select 1 from friendships f
    where f.status = 'accepted'
      and ((f.requester_id = $1 and f.addressee_id = $2)
        or (f.requester_id = $2 and f.addressee_id = $1))
)
-- A hidden pair's thread is closed (#3202), refused by the same zero rows.
and not rider_hidden($1, $2)
-- An attached image must belong to THIS pair. Serving already scopes by pair,
-- so a foreign id could never be viewed — but referencing one would pin its
-- bytes past the sweep, which is how a client escapes the storage bound.
and ($4::uuid is null or exists (
    select 1 from dm_images i
    where i.id = $4
      and least(i.sender_id, i.recipient_id) = least($1::uuid, $2::uuid)
      and greatest(i.sender_id, i.recipient_id) = greatest($1::uuid, $2::uuid)
))
returning id, created_at;

-- name: SendDmPoke :one
-- A poke is a line of its own (#2721), gated exactly like SendDm: the
-- friendship row is the permission, and zero rows back is the refusal.
insert into dm_messages (sender_id, recipient_id, text, poke)
select $1, $2, $3, true
where exists (
    select 1 from friendships f
    where f.status = 'accepted'
      and ((f.requester_id = $1 and f.addressee_id = $2)
        or (f.requester_id = $2 and f.addressee_id = $1))
)
-- A hidden pair's thread is closed (#3202), refused by the same zero rows.
and not rider_hidden($1, $2)
returning id, created_at;

-- name: SaveDmImage :one
-- Gated identically to SendDm (#285): an image is a message body, so it must
-- clear the same friendship bar before a single byte is stored.
insert into dm_images (sender_id, recipient_id, mime, bytes)
select $1, $2, $3, $4
where exists (
    select 1 from friendships f
    where f.status = 'accepted'
      and ((f.requester_id = $1 and f.addressee_id = $2)
        or (f.requester_id = $2 and f.addressee_id = $1))
)
-- A hidden pair's thread is closed (#3202), refused by the same zero rows.
and not rider_hidden($1, $2)
returning id;

-- name: GetDmImage :one
-- The row's own pair is the permission: readable by its sender or recipient,
-- nobody else — no friendship re-check, an unfriending must not black out
-- pictures already delivered.
select mime, bytes from dm_images
where id = sqlc.arg(image_id)
  and (sender_id = sqlc.arg(viewer_id) or recipient_id = sqlc.arg(viewer_id));

-- name: PruneDmImages :exec
-- Swept with the pair's 500-message bound: an image outlives neither its
-- message nor a 15-minute grace for uploads still awaiting their send.
delete from dm_images i
where least(i.sender_id, i.recipient_id) = least($1::uuid, $2::uuid)
  and greatest(i.sender_id, i.recipient_id) = greatest($1::uuid, $2::uuid)
  and i.created_at < now() - interval '15 minutes'
  and not exists (
      select 1 from dm_messages m where m.image_id = i.id
  );

-- name: PruneDms :exec
-- The bound per pair, protocol.MaxChannelLines — SPEC's one 500-message
-- bound, pruned on write like a text channel.
delete from dm_messages dm
where least(dm.sender_id, dm.recipient_id) = least($1::uuid, $2::uuid)
  and greatest(dm.sender_id, dm.recipient_id) = greatest($1::uuid, $2::uuid)
  and dm.id not in (
    select keep.id from (
        select id from dm_messages
        where least(sender_id, recipient_id) = least($1::uuid, $2::uuid)
          and greatest(sender_id, recipient_id) = greatest($1::uuid, $2::uuid)
        order by created_at desc
        limit sqlc.arg(keep)::integer
    ) keep
);

-- name: ListDms :many
-- One pair's thread: the NEWEST `page` after `after`, oldest-first for
-- rendering, the shape ListRoomChat has (#1813). It used to take the oldest
-- 200 of a pair's 500, so a long thread opened weeks back and a rider's own
-- send fell past the page. The id breaks a same-millisecond tie.
select m.id, m.sender_id, m.text, m.image_id, m.created_at, m.edited_at, m.deleted_at, m.expires_at, m.poke
from (
    select * from dm_messages
    where least(sender_id, recipient_id) = least($1::uuid, $2::uuid)
      and greatest(sender_id, recipient_id) = greatest($1::uuid, $2::uuid)
      and created_at > $3
      and (expires_at is null or expires_at > now())
    order by created_at desc, id desc
    limit sqlc.arg(page)::integer
) m
order by m.created_at, m.id;

-- name: GetDmMessage :one
-- Pair-scoped, like every other read here: a message id from someone else's
-- conversation must not even confirm it exists. Read before the edit so the
-- handler can answer 404 and 403 separately (errors.md).
select sender_id, text, image_id from dm_messages
where id = $1
  and least(sender_id, recipient_id) = least($2::uuid, $3::uuid)
  and greatest(sender_id, recipient_id) = greatest($2::uuid, $3::uuid)
  and (expires_at is null or expires_at > now());

-- name: DeleteExpiredDms :execrows
-- A DM whose timer ran out (#2644) leaves no tombstone: nothing was taken
-- back, the line simply ended, and both sides already knew when.
delete from dm_messages
where id in (
    select id from dm_messages
    where expires_at <= now()
    limit 10000
);

-- name: EditDmMessage :one
-- Only the sender rewrites their own line (#865). No friendship re-check:
-- unfriending ends the conversation, it does not freeze what you already
-- said — the same reasoning GetDmImage records for delivered pictures. A
-- hidden pair's thread is closed (#4152): a rewrite would reach the other
-- rider as new words, so it is refused by the same zero rows.
update dm_messages
set text = $4, edited_at = now()
where id = $1 and sender_id = $2
  and least(sender_id, recipient_id) = least($2::uuid, $3::uuid)
  and greatest(sender_id, recipient_id) = greatest($2::uuid, $3::uuid)
  and not rider_hidden($2, $3)
returning edited_at;

-- name: ListDmEdits :many
-- Every rewritten line in the pair (#865), for the same reason the reactions
-- below cover the whole pair: `after` narrows a poll to messages created
-- since, and an edit does not move created_at — so a line the reader already
-- has would otherwise never come back carrying its new text. Only the edited
-- ones, which is normally a handful of the 500 a pair keeps.
select id, text, edited_at from dm_messages
where least(sender_id, recipient_id) = least($1::uuid, $2::uuid)
  and greatest(sender_id, recipient_id) = greatest($1::uuid, $2::uuid)
  and edited_at is not null;

-- name: ListDmReactions :many
-- Counts per message+emoji for the whole pair, plus whether the viewer is
-- in — like ListChatReactions, but pair-scoped instead of room-scoped since
-- a DM message already carries its own two participants.
select r.message_id, r.emoji,
       count(*) as total,
       bool_or(r.user_id = $3) as mine
from dm_reactions r
join dm_messages m on m.id = r.message_id
where least(m.sender_id, m.recipient_id) = least($1::uuid, $2::uuid)
  and greatest(m.sender_id, m.recipient_id) = greatest($1::uuid, $2::uuid)
  -- A hidden pair's reactions never reach each other (#3202).
  and not rider_hidden(r.user_id, $3)
group by r.message_id, r.emoji;

-- name: AddDmReaction :execrows
-- Toggle half 1: no-op when already reacted (the conflict), so the caller
-- knows to remove instead. Scoped to the message's own pair — no separate
-- friendship recheck, same as viewing a delivered image (GetDmImage):
-- unfriending ends new sends, it does not black out reacting to history.
insert into dm_reactions (message_id, user_id, emoji)
select $1, $2, $3
where exists (
    select 1 from dm_messages
    where id = $1
      and least(sender_id, recipient_id) = least($4::uuid, $5::uuid)
      and greatest(sender_id, recipient_id) = greatest($4::uuid, $5::uuid)
)
on conflict do nothing;

-- name: RemoveDmReaction :execrows
-- Pair-scoped like the insert.
delete from dm_reactions r
using dm_messages m
where r.message_id = $1 and r.user_id = $2 and r.emoji = $3
  and m.id = r.message_id
  and least(m.sender_id, m.recipient_id) = least($4::uuid, $5::uuid)
  and greatest(m.sender_id, m.recipient_id) = greatest($4::uuid, $5::uuid);

-- name: CountDmReaction :one
-- The toggle's answer, counted as the thread counts it for this viewer.
select count(*) from dm_reactions
where message_id = @message_id and emoji = @emoji and not rider_hidden(user_id, @viewer);

-- name: ListDmHeads :many
-- The conversation list: my FRIENDS with their latest line, one row per
-- peer (ordered by peer id — distinct on wants its key first; the client
-- sorts newest-first). The friendship is the channel (ADR-0012): remove the
-- friend and the row leaves both lists, and the peer's current name, face
-- and level stop reaching someone the rider removed (#1814). The messages
-- themselves stay until pruned, so a re-friend finds them.
--
-- `unread` is whether the peer said anything since I last read the thread on
-- any device (#2711) — asked of the whole pair, not the head, so my reply on
-- top does not hide their line beneath it. A thread never read is unread, as
-- a channel never read is (UnreadByChannel).
select h.peer_id, h.display_name, h.avatar_url, h.total_xp,
    h.status_emoji, h.status_emoji_id, h.status_text, h.status_expires_at,
    h.text, h.image_id, h.sender_id, h.created_at, h.poke,
    exists (
        select 1 from dm_messages i
        where least(i.sender_id, i.recipient_id) = least($1::uuid, h.peer_id)
          and greatest(i.sender_id, i.recipient_id) = greatest($1::uuid, h.peer_id)
          and i.sender_id = h.peer_id
          and i.deleted_at is null
          and (i.expires_at is null or i.expires_at > now())
          and i.created_at > coalesce(
              (select r.read_at from dm_reads r where r.user_id = $1 and r.peer_id = h.peer_id),
              '-infinity')
    ) as unread
from (
    select distinct on (peer.id)
        peer.id as peer_id, peer.display_name, peer.avatar_url,
        user_total_xp(peer.id)::bigint as total_xp,
        -- Their status line (ADR-0060): a friend's, like everything here.
        peer.status_emoji, peer.status_emoji_id, peer.status_text, peer.status_expires_at,
        m.text, m.image_id, m.sender_id, m.created_at, m.poke
    from dm_messages m
    join users peer
      on peer.id = case when m.sender_id = $1 then m.recipient_id else m.sender_id end
    join friendships f
      on f.status = 'accepted'
     and ((f.requester_id = $1 and f.addressee_id = peer.id)
       or (f.requester_id = peer.id and f.addressee_id = $1))
    where (m.sender_id = $1 or m.recipient_id = $1)
      -- A hidden pair's thread leaves both lists, as an unfriending's does.
      and not rider_hidden($1, peer.id)
      and (m.expires_at is null or m.expires_at > now())
    order by peer.id, m.created_at desc
    limit 1000 -- an engineering bound (#1416): peers are friends, and friends are few
) h;

-- name: MarkDmRead :exec
-- The reader's own cursor (ADR-0012 amended 2026-09-24): written and read by
-- the reader alone, never by the peer. It moves to the line the reader was
-- shown, up_to, by that line's own created_at (#2750): now() also covered
-- whatever landed between the thread's fetch and this write. No up_to — a
-- tab on the script from before — means the pair's newest line. Never
-- backwards, so a device with an older view cannot un-read another's read.
-- A pair with no such line gets no row, which also keeps an unknown id from
-- reaching the foreign key.
insert into dm_reads (user_id, peer_id, read_at)
select @user_id, @peer_id, max(created_at)
from dm_messages
where least(sender_id, recipient_id) = least(@user_id::uuid, @peer_id::uuid)
  and greatest(sender_id, recipient_id) = greatest(@user_id::uuid, @peer_id::uuid)
  and (sqlc.narg(up_to)::uuid is null or id = sqlc.narg(up_to))
having max(created_at) is not null
on conflict (user_id, peer_id) do update set read_at = greatest(dm_reads.read_at, excluded.read_at);

-- name: GetDmReadAt :one
select read_at from dm_reads where user_id = $1 and peer_id = $2;

-- name: DeleteDmMessage :one
-- A tombstone, not a removal (#2418): the row stays so the poll can carry
-- "this is gone" to the other side, and everything that WAS the message
-- leaves with the same statement — the words, and the picture, whose blob
-- PruneDmImages then sweeps like any other unreferenced one.
--
-- Sender only, pair-scoped, and idempotent on a line already deleted: the
-- `deleted_at is null` guard means a second delete returns no row, which the
-- handler answers 404 rather than stamping a new time on a tombstone.
--
-- No friendship re-check, for the reason EditDmMessage records: unfriending
-- ends the conversation, it does not freeze what you already said.
update dm_messages
set text = '', image_id = null, deleted_at = now()
where id = $1 and sender_id = $2 and deleted_at is null
  and least(sender_id, recipient_id) = least($2::uuid, $3::uuid)
  and greatest(sender_id, recipient_id) = greatest($2::uuid, $3::uuid)
returning deleted_at;

-- name: ListDmDeleted :many
-- Which of the pair's lines are tombstones, for the same reason ListDmEdits
-- exists: deleting does not move created_at, so `after` can never bring the
-- news back with the messages. Ids only — there is nothing else left.
select id from dm_messages
where least(sender_id, recipient_id) = least($1::uuid, $2::uuid)
  and greatest(sender_id, recipient_id) = greatest($1::uuid, $2::uuid)
  and deleted_at is not null;
