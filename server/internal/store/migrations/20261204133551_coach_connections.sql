-- +goose Up
-- Connecting Claude with a WattRoom sign-in (OAuth 2.1, docs/spec/coach.md).
-- A connection is a row in api_tokens, beside the rider's personal tokens:
-- the same list on Settings › Data, the same purge cascade, the same sweep on
-- recovery. Its token_hash is the refresh token's; access_hash is the current
-- short-lived access token's. Null client_id is a personal token, as before.
alter table api_tokens add column client_id text;
alter table api_tokens add column access_hash bytea unique;
alter table api_tokens add column access_expires_at timestamptz;

-- Clients that registered themselves (RFC 7591). A client that names itself
-- by a metadata URL (CIMD) has no row: its document is the registration.
create table oauth_clients (
    id            text primary key,
    name          text not null,
    redirect_uris text[] not null,
    created_at    timestamptz not null default now()
);

-- +goose Down
drop table if exists oauth_clients;
alter table api_tokens drop column if exists access_expires_at;
alter table api_tokens drop column if exists access_hash;
alter table api_tokens drop column if exists client_id;
