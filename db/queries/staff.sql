-- Staff (admins and teachers) of a gym (internal/people). Every query takes gym_id.

-- name: StaffList :many
SELECT sqlc.embed(m), u.phone_e164, u.email, u.photo_key, u.last_login_at
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.gym_id = ? AND m.role IN ('admin', 'teacher')
ORDER BY FIELD(m.role, 'admin', 'teacher'), m.full_name, m.id;

-- name: StaffGet :one
SELECT sqlc.embed(m), u.phone_e164, u.email, u.photo_key, u.last_login_at
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.gym_id = ? AND m.id = ? AND m.role IN ('admin', 'teacher');

-- name: StaffGetForUpdate :one
SELECT * FROM memberships WHERE gym_id = ? AND id = ? AND role IN ('admin', 'teacher') FOR UPDATE;

-- name: StaffLockAdmins :many
-- Locks the gym's admin rows: the last-admin check and the change happen under the same locks.
SELECT id FROM memberships WHERE gym_id = ? AND role = 'admin' ORDER BY id FOR UPDATE;

-- name: StaffSetRole :exec
UPDATE memberships SET role = ? WHERE gym_id = ? AND id = ?;
