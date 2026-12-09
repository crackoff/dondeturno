-- Schedules and weekly templates.

-- name: ListSchedules :many
SELECT * FROM schedules WHERE gym_id = ? ORDER BY valid_from DESC, id;

-- name: GetSchedule :one
SELECT * FROM schedules WHERE gym_id = ? AND id = ?;

-- name: GetScheduleForUpdate :one
SELECT * FROM schedules WHERE gym_id = ? AND id = ? FOR UPDATE;

-- name: GetScheduleByName :one
SELECT * FROM schedules WHERE gym_id = ? AND name = ? ORDER BY id LIMIT 1;

-- name: CreateSchedule :execlastid
INSERT INTO schedules (gym_id, name, valid_from, valid_to) VALUES (?, ?, ?, ?);

-- name: UpdateSchedule :exec
UPDATE schedules SET name = ?, valid_from = ?, valid_to = ? WHERE gym_id = ? AND id = ?;

-- name: PublishSchedule :exec
UPDATE schedules SET status = 'published', published_at = COALESCE(published_at, ?) WHERE gym_id = ? AND id = ?;

-- name: DeleteSchedule :exec
DELETE FROM schedules WHERE gym_id = ? AND id = ?;

-- name: CountTemplatesBySchedule :many
SELECT schedule_id, COUNT(*) AS n FROM session_templates WHERE gym_id = ? GROUP BY schedule_id;

-- name: CountUpcomingOneTimeBySchedule :many
SELECT schedule_id, COUNT(*) AS n FROM sessions
WHERE gym_id = ? AND template_id IS NULL AND status = 'scheduled' AND starts_at > ?
GROUP BY schedule_id;

-- name: CountStudentsBySchedule :many
SELECT sa.schedule_id, COUNT(*) AS n
FROM schedule_access sa
JOIN memberships m ON m.gym_id = sa.gym_id AND m.id = sa.membership_id
WHERE sa.gym_id = ? AND m.role = 'student'
GROUP BY sa.schedule_id;

-- name: DeleteScheduleBookings :exec
DELETE FROM bookings
WHERE bookings.gym_id = sqlc.arg(gym_id)
  AND bookings.session_id IN (SELECT s.id FROM sessions s WHERE s.gym_id = sqlc.arg(gym_id) AND s.schedule_id = sqlc.arg(schedule_id));

-- name: DeleteScheduleSessions :exec
DELETE FROM sessions WHERE gym_id = ? AND schedule_id = ?;

-- name: DeleteScheduleTemplates :exec
DELETE FROM session_templates WHERE gym_id = ? AND schedule_id = ?;

-- name: ListScheduleTemplates :many
SELECT * FROM session_templates WHERE gym_id = ? AND schedule_id = ? ORDER BY weekday, start_local, id;

-- name: GetTemplate :one
SELECT * FROM session_templates WHERE gym_id = ? AND id = ?;

-- name: GetTemplateForUpdate :one
SELECT * FROM session_templates WHERE gym_id = ? AND id = ? FOR UPDATE;

-- name: CreateTemplate :execlastid
INSERT INTO session_templates (gym_id, schedule_id, activity_id, weekday, start_local, duration_min, capacity, valid_from, valid_to)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: UpdateTemplate :exec
UPDATE session_templates
SET activity_id = ?, weekday = ?, start_local = ?, duration_min = ?, capacity = ?, valid_from = ?, valid_to = ?, updated_at = ?
WHERE gym_id = ? AND id = ?;

-- name: SetTemplateExpandedUntil :exec
UPDATE session_templates SET expanded_until = ? WHERE gym_id = ? AND id = ?;

-- name: DeleteTemplate :exec
DELETE FROM session_templates WHERE gym_id = ? AND id = ?;

-- name: ListExpansionTemplates :many
-- Templates of active gyms with what expansion needs.
SELECT t.id, t.gym_id, t.expanded_until, t.valid_to, s.valid_to AS schedule_valid_to, g.timezone
FROM session_templates t
JOIN schedules s ON s.gym_id = t.gym_id AND s.id = t.schedule_id
JOIN gyms g ON g.id = t.gym_id
WHERE g.status = 'active'
ORDER BY t.gym_id, t.id;
