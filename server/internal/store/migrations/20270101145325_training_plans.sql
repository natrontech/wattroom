-- +goose Up
-- A training plan a rider follows (docs/spec/workouts.md "Training plans"):
-- which one, from which Monday to which Sunday, and the FTP it started at.
-- Its rides are ordinary planned days. They name one of WattRoom's library
-- workouts, which live in the web client, so the row keeps the name and the
-- minutes the client gave: eighteen rides would otherwise be eighteen copies
-- on the rider's shelf.
--
-- Expand only (ADR-0019): a new table, nullable columns, and workout_id loses
-- NOT NULL (widening: the release before this always writes it, and its inner
-- join on workouts passes over a library row).
create table training_plans (
    id         uuid        primary key default gen_random_uuid(),
    user_id    uuid        not null references users (id) on delete cascade,
    plan       text        not null,
    start_day  date        not null,
    end_day    date        not null,
    ftp_watts  integer     not null,
    created_at timestamptz not null default now()
);
create index training_plans_user on training_plans (user_id, start_day desc);

alter table personal_plans alter column workout_id drop not null;
alter table personal_plans add column library_id text;
alter table personal_plans add column library_name text;
alter table personal_plans add column library_minutes integer;
-- Stopping a plan keeps the days already past.
alter table personal_plans add column training_id uuid references training_plans (id) on delete set null;
alter table personal_plans add constraint personal_plans_one_workout
    check ((workout_id is null) <> (library_id is null));
create index personal_plans_training on personal_plans (training_id) where training_id is not null;

-- +goose Down
drop index if exists personal_plans_training;
alter table personal_plans drop constraint if exists personal_plans_one_workout;
delete from personal_plans where workout_id is null;
alter table personal_plans drop column if exists training_id;
alter table personal_plans drop column if exists library_minutes;
alter table personal_plans drop column if exists library_name;
alter table personal_plans drop column if exists library_id;
alter table personal_plans alter column workout_id set not null;
drop table if exists training_plans;
