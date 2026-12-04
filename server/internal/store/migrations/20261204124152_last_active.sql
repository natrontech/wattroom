-- +goose Up
-- When a rider last had WattRoom open, for their crews to read as "active
-- 2 h ago" (docs/spec/crew.md). Coarse on purpose: the server writes it in
-- five-minute steps while the lobby socket is open, so it never says more
-- than that. Null is a rider not seen since this column came.
--
-- Expand only (ADR-0019): a nullable column the release before this one
-- never reads.
alter table users add column last_active_at timestamptz;

-- +goose Down
alter table users drop column if exists last_active_at;
