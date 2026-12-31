-- +goose Up
-- Whether a ride on the rider's own route goes to Strava with its map: the
-- route's coordinates between its hidden ends (docs/spec/roads.md, "A route's
-- place"). On until the rider turns it off, as the upload itself is.
--
-- Expand only (ADR-0019): a column with a default, which the release before
-- this one never reads.
alter table users add column strava_map boolean not null default true;

-- +goose Down
alter table users drop column if exists strava_map;
