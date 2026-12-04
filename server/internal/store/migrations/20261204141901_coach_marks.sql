-- +goose Up
-- What a coach made (docs/spec/coach.md): the connected app's name on a
-- shelf workout or a planned day it saved, so the rider sees "From Claude"
-- and removes it in WattRoom. Null is the rider's own.
--
-- Expand only (ADR-0019): nullable columns the release before this one never
-- reads.
alter table workouts add column coach text;
alter table personal_plans add column coach text;

-- +goose Down
alter table personal_plans drop column if exists coach;
alter table workouts drop column if exists coach;
