-- Platform owner: all gyms (internal/platform).

-- name: PlatformListGyms :many
SELECT sqlc.embed(g),
       (SELECT COUNT(*) FROM memberships m WHERE m.gym_id = g.id AND m.role = 'student') AS student_count,
       (SELECT COUNT(*) FROM schedules s WHERE s.gym_id = g.id) AS schedule_count
FROM gyms g
ORDER BY g.name, g.id;

-- name: PlatformGetGym :one
SELECT sqlc.embed(g),
       (SELECT COUNT(*) FROM memberships m WHERE m.gym_id = g.id AND m.role = 'student') AS student_count,
       (SELECT COUNT(*) FROM schedules s WHERE s.gym_id = g.id) AS schedule_count
FROM gyms g
WHERE g.id = ?;

-- name: PlatformListAdmins :many
SELECT m.id, m.gym_id, m.full_name, m.first_login_at, u.phone_e164, u.email
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.role = 'admin'
ORDER BY m.gym_id, m.full_name, m.id;

-- name: PlatformListGymAdmins :many
SELECT m.id, m.gym_id, m.full_name, m.first_login_at, u.phone_e164, u.email
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.role = 'admin' AND m.gym_id = ?
ORDER BY m.full_name, m.id;

-- name: PlatformUpdateGym :exec
UPDATE gyms SET slug = ?, name = ?, country = ?, timezone = ?, color = ? WHERE id = ?;
