-- name: CreatePersonalPlan :one
-- A shelf workout on a day (#4615). Inserted only when the workout is the
-- rider's own: someone else's id inserts nothing and reads as absent.
insert into personal_plans (user_id, workout_id, day, coach)
select @user_id::uuid, w.id, @day::date, sqlc.narg('coach')::text
from workouts w
where w.id = @workout_id::uuid and w.owner_id = @user_id::uuid
returning id;

-- name: CreateLibraryPlan :one
-- One of WattRoom's library workouts on a day, by the id and the name the
-- client knows it by. Its training plan only while the rider still follows
-- it: an undo after the plan was stopped puts back the day alone.
insert into personal_plans (user_id, day, library_id, library_name, library_minutes, training_id)
values (@user_id::uuid, @day::date, @library_id::text, @library_name::text, @library_minutes::int,
    (select t.id from training_plans t where t.id = sqlc.narg('training_id')::uuid and t.user_id = @user_id::uuid))
returning id;

-- name: CountUpcomingPersonalPlans :one
-- The 100-plan ceiling, counted with the rider's row locked inside the
-- transaction that inserts (#1413's lesson).
select count(*) from personal_plans where user_id = $1 and day >= $2;

-- name: ListPersonalPlans :many
-- One rider's plans from one day through another, in day order, each with
-- the workout it names as the shelf holds it now, or the library one it kept.
select p.id, p.day, p.workout_id, coalesce(w.name, p.library_name, '')::text as workout_name,
    w.definition, p.coach, p.library_id, p.library_minutes, p.training_id
from personal_plans p
left join workouts w on w.id = p.workout_id
where p.user_id = @user_id::uuid and p.day between @from_day::date and @to_day::date
order by p.day, p.created_at, p.id;

-- name: MovePersonalPlan :execrows
update personal_plans set day = @day::date where id = @id::uuid and user_id = @user_id::uuid;

-- name: DeletePersonalPlan :execrows
delete from personal_plans where id = $1 and user_id = $2;

-- name: GetPersonalPlan :one
-- One planned day of the rider's, for a coach to say what it unplanned.
select p.day, p.workout_id, coalesce(p.library_name, '')::text as library_name
from personal_plans p where p.id = $1 and p.user_id = $2;

-- name: CreateTrainingPlan :one
-- One plan at a time: none while another still runs on its first day, or
-- begins after it. Read with the rider's row locked, as the ceiling is.
insert into training_plans (user_id, plan, start_day, end_day, ftp_watts)
select @user_id::uuid, @plan::text, @start_day::date, @end_day::date, @ftp_watts::int
where not exists (
    select 1 from training_plans t where t.user_id = @user_id::uuid and t.end_day >= @start_day::date
)
returning id;

-- name: LatestTrainingPlan :one
select id, plan, start_day, end_day, ftp_watts from training_plans
where user_id = $1 order by start_day desc limit 1;

-- name: DeleteTrainingRidesFrom :exec
-- What is still to ride of a plan being stopped.
delete from personal_plans where user_id = @user_id::uuid and training_id = @training_id::uuid and day >= @from_day::date;

-- name: DeleteTrainingPlan :execrows
delete from training_plans where id = $1 and user_id = $2;
