-- name: CreateToken :one
insert into api_tokens (user_id, name, token_hash, can_write)
values ($1, $2, $3, $4)
returning id, created_at;

-- name: CountUserTokens :one
-- The ceiling's count, read under LockUser in the same transaction as the
-- insert (#2258): list-then-insert let concurrent requests all see nine.
-- Personal tokens only: connected apps have their own ceiling (TrimConnections).
select count(*) from api_tokens where user_id = $1 and client_id is null;

-- name: ListUserTokens :many
-- Personal tokens and connected apps in one list; `app` marks a connection
-- made with a sign-in (OAuth) rather than a pasted token.
select id, name, created_at, last_used_at, coalesce(can_write, false)::boolean as can_write,
       (client_id is not null)::boolean as app
from api_tokens where user_id = $1
order by created_at desc;

-- name: DeleteToken :execrows
delete from api_tokens where id = $1 and user_id = $2;

-- name: GetUserByTokenHash :one
-- The bearer-auth lookup (ADR-0017): hash in, owner out.
select u.* from users u
join api_tokens t on t.user_id = u.id
where t.token_hash = $1 and t.client_id is null;

-- name: TokenCanWrite :one
-- Whether the rider marked this token for planning (#4207); null, every
-- token minted before that, is read-only.
select coalesce(can_write, false)::boolean from api_tokens where token_hash = $1 and client_id is null;

-- name: TouchToken :exec
update api_tokens set last_used_at = now() where token_hash = $1;

-- name: DeleteUserTokens :execrows
-- Recovery's sweep (#2811): a token a borrowed session minted is a second
-- way in that ending sessions never reached.
delete from api_tokens where user_id = $1;

-- name: CreateConnection :one
-- A rider allowed an app (OAuth): token_hash is the refresh token's.
insert into api_tokens (user_id, name, token_hash, can_write, client_id, access_hash, access_expires_at)
values ($1, $2, $3, $4, $5, $6, $7)
returning id;

-- name: TrimConnections :exec
-- Ten apps at most: every fresh connection from a self-registering client is
-- a new row, so the least recently used goes rather than the new one.
delete from api_tokens d where d.id in (
    select t.id from api_tokens t where t.user_id = sqlc.arg(user_id) and t.client_id is not null
    order by coalesce(t.last_used_at, t.created_at) desc offset 10
);

-- name: ConnectionByAccessHash :one
-- The MCP bearer lookup for a connected app: a live access token only.
select sqlc.embed(u), coalesce(t.can_write, false)::boolean as can_write, t.name as app
from users u
join api_tokens t on t.user_id = u.id
where t.access_hash = $1 and t.client_id is not null and t.access_expires_at > now();

-- name: TouchConnection :exec
update api_tokens set last_used_at = now() where access_hash = $1;

-- name: RotateConnection :one
-- A refresh: the presented refresh token is spent, a new pair replaces it.
-- A connection unused for 90 days has lapsed.
update api_tokens
set token_hash = sqlc.arg(new_refresh), access_hash = sqlc.arg(new_access),
    access_expires_at = sqlc.arg(access_expires_at), last_used_at = now()
where token_hash = sqlc.arg(old_refresh) and client_id = sqlc.arg(client_id)
  and coalesce(last_used_at, created_at) > now() - interval '90 days'
returning coalesce(can_write, false)::boolean as can_write;

-- name: RevokeConnection :execrows
-- RFC 7009: the app hands back either of its tokens; the connection goes.
delete from api_tokens
where client_id = sqlc.arg(client_id)
  and (token_hash = sqlc.arg(hash) or access_hash = sqlc.arg(hash));

-- name: CreateOAuthClient :exec
insert into oauth_clients (id, name, redirect_uris) values ($1, $2, $3);

-- name: GetOAuthClient :one
select id, name, redirect_uris from oauth_clients where id = $1;

-- name: PruneOAuthClients :exec
-- A registration nobody connected with within a day is dropped: Claude
-- registers afresh on every new connection.
delete from oauth_clients c
where c.created_at < now() - interval '1 day'
  and not exists (select 1 from api_tokens t where t.client_id = c.id);
