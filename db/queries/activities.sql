-- Activity types (admin "Actividades").

-- name: ListActivities :many
-- pattern: LIKE pattern on the name ('%' for all); active NULL = all.
SELECT * FROM activities
WHERE gym_id = sqlc.arg(gym_id)
  AND (sqlc.narg(active) IS NULL OR active = sqlc.narg(active))
  AND name LIKE sqlc.arg(pattern)
ORDER BY active DESC, name, id;

-- name: GetActivity :one
SELECT * FROM activities WHERE gym_id = ? AND id = ?;

-- name: GetActivityForUpdate :one
SELECT * FROM activities WHERE gym_id = ? AND id = ? FOR UPDATE;

-- name: GetActivityByName :one
SELECT * FROM activities WHERE gym_id = ? AND name = ? ORDER BY id LIMIT 1;

-- name: CreateActivity :execlastid
INSERT INTO activities (gym_id, name, color, default_duration_min, default_capacity) VALUES (?, ?, ?, ?, ?);

-- name: UpdateActivity :exec
UPDATE activities SET name = ?, color = ?, default_duration_min = ?, default_capacity = ?, active = ?
WHERE gym_id = ? AND id = ?;

-- name: DeleteActivity :exec
DELETE FROM activities WHERE gym_id = ? AND id = ?;

-- name: ListTemplateActivityUsage :many
-- Schedules that have a weekly class of each activity ("Se usa en").
SELECT DISTINCT t.activity_id, s.id AS schedule_id, s.name AS schedule_name
FROM session_templates t
JOIN schedules s ON s.gym_id = t.gym_id AND s.id = t.schedule_id
WHERE t.gym_id = ?
ORDER BY s.name, s.id;

-- name: ListUpcomingActivityUsage :many
-- Schedules that have an upcoming class of each activity.
SELECT DISTINCT x.activity_id, s.id AS schedule_id, s.name AS schedule_name
FROM sessions x
JOIN schedules s ON s.gym_id = x.gym_id AND s.id = x.schedule_id
WHERE x.gym_id = ? AND x.status = 'scheduled' AND x.starts_at > ?
ORDER BY s.name, s.id;

-- name: CountActivitySessions :one
SELECT COUNT(*) FROM sessions WHERE gym_id = ? AND activity_id = ?;

-- name: ListActivityTemplates :many
SELECT * FROM session_templates WHERE gym_id = ? AND activity_id = ? ORDER BY id;
