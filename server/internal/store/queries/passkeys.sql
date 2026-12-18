-- name: CreatePasskey :one
insert into passkeys (credential_id, user_id, credential, name)
values ($1, $2, $3, $4)
returning *;

-- name: CountUserPasskeys :one
-- The ceiling's authoritative count (#2258), read under LockUser at the
-- moment of the insert. The start of the ceremony counts too, so a rider at
-- the cap is refused before a browser prompt they cannot use; that read is
-- courtesy, this one is the rule.
select count(*) from passkeys where user_id = $1;

-- name: ListUserPasskeys :many
select * from passkeys where user_id = $1 order by created_at;

-- name: TouchPasskey :exec
-- Every login rewrites the record: the signature counter inside it moves, and
-- go-webauthn hands back the credential it validated with.
update passkeys
set credential = $2, last_used_at = now()
where credential_id = $1;

-- name: RenamePasskey :one
update passkeys set name = $3 where credential_id = $1 and user_id = $2
returning *;

-- name: DeletePasskey :execrows
delete from passkeys where credential_id = $1 and user_id = $2;

-- name: LockUser :exec
-- The row every credential removal serialises on (#824): count-then-delete
-- in two statements let two removals both count two and both proceed, and
-- a guarded delete alone does not close it either — under READ COMMITTED,
-- deletes of different rows never block each other and each statement's
-- subquery reads its own snapshot. Holding the user's row makes the second
-- removal wait, then count one.
select 1 from users where id = $1 for update;

-- name: CountUserCredentials :one
-- Providers, passkeys and a verified address (a code mailed to it signs in)
-- together: what a rider can never take to zero (ADR-0029). One query so the
-- passkey, provider and address removal paths cannot disagree about what
-- "last credential" means.
select (select count(*) from identities i where i.user_id = @user_id)
     + (select count(*) from passkeys p where p.user_id = @user_id)
     + (select count(*) from users u where u.id = @user_id and u.email_verified_at is not null) as total;
