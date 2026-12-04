-- +goose Up
-- Web Push (WATTROOM.md "Notifications"): one row per browser that asked for
-- notifications while WattRoom is closed. `kinds` is what this browser opted
-- into, one switch each in Settings; a row with none is deleted, not kept.
-- The endpoint is the push service's URL for that browser, and the two keys
-- encrypt for it (RFC 8291). A push service answering 404 or 410 deletes the
-- row.
--
-- Expand only (ADR-0019): a new table and a nullable column the release
-- before this one never reads.
create table push_subscriptions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    endpoint text not null unique,
    p256dh bytea not null,
    auth bytea not null,
    kinds text[] not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index push_subscriptions_user_id_idx on push_subscriptions (user_id);

-- The ten-minute push before a planned session, claimed the way reminded_at
-- claims the hour-before mail (#841): its own column, because the two are
-- sent at different times by different loops.
alter table scheduled_sessions add column push_reminded_at timestamptz;

-- +goose Down
alter table scheduled_sessions drop column if exists push_reminded_at;
drop table if exists push_subscriptions;
