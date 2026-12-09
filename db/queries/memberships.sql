-- name: ListMembershipsForUser :many
SELECT sqlc.embed(m), sqlc.embed(g)
FROM memberships m
JOIN gyms g ON g.id = m.gym_id
WHERE m.user_id = ?
ORDER BY g.name, g.id, FIELD(m.role, 'admin', 'teacher', 'student');

-- name: CountMembershipsForUser :one
SELECT COUNT(*) FROM memberships WHERE user_id = ?;

-- name: ListUserGymMemberships :many
-- All roles of one user in one gym (admin first).
SELECT * FROM memberships
WHERE gym_id = ? AND user_id = ?
ORDER BY FIELD(role, 'admin', 'teacher', 'student');

-- name: GetMembershipByGymUserRole :one
SELECT * FROM memberships WHERE gym_id = ? AND user_id = ? AND role = ?;

-- name: GetMembership :one
SELECT * FROM memberships WHERE gym_id = ? AND id = ?;

-- name: CreateMembership :execlastid
INSERT INTO memberships (gym_id, user_id, role, full_name, invited_at) VALUES (?, ?, ?, ?, ?);

-- name: SetMembershipFullName :exec
UPDATE memberships SET full_name = ? WHERE gym_id = ? AND id = ?;

-- name: SetMembershipStatus :exec
UPDATE memberships SET status = ?, hold_since = ? WHERE gym_id = ? AND id = ?;

-- name: SetMembershipInvited :exec
UPDATE memberships SET invited_at = ? WHERE gym_id = ? AND id = ?;

-- name: MarkUserMembershipsFirstLogin :exec
UPDATE memberships SET first_login_at = ? WHERE user_id = ? AND first_login_at IS NULL;

-- name: MarkMembershipFirstLogin :exec
UPDATE memberships SET first_login_at = ? WHERE id = ? AND first_login_at IS NULL;

-- name: AddScheduleAccess :exec
INSERT IGNORE INTO schedule_access (gym_id, schedule_id, membership_id) VALUES (?, ?, ?);
