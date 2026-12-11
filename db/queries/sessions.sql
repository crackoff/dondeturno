-- Concrete sessions (classes).

-- name: InsertOccurrence :execrows
-- Idempotent template expansion: an existing (template_id, occurrence_date) is left alone.
INSERT INTO sessions (gym_id, schedule_id, activity_id, template_id, occurrence_date, starts_at, ends_at, capacity)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE id = id;

-- name: CreateOneTimeSession :execlastid
INSERT INTO sessions (gym_id, schedule_id, activity_id, starts_at, ends_at, capacity)
VALUES (?, ?, ?, ?, ?, ?);

-- name: GetSession :one
SELECT * FROM sessions WHERE gym_id = ? AND id = ?;

-- name: GetSessionForUpdate :one
SELECT * FROM sessions WHERE gym_id = ? AND id = ? FOR UPDATE;

-- name: UpdateSessionRow :exec
UPDATE sessions
SET activity_id = ?, occurrence_date = ?, starts_at = ?, ends_at = ?, capacity = ?, overridden = ?, updated_at = ?
WHERE gym_id = ? AND id = ?;

-- name: CancelSessionRow :exec
UPDATE sessions SET status = 'cancelled', cancel_reason = ?, cancelled_at = ?, updated_at = ?
WHERE gym_id = ? AND id = ?;

-- name: DetachSession :exec
UPDATE sessions SET template_id = NULL WHERE gym_id = ? AND id = ?;

-- name: DetachTemplateSessions :exec
UPDATE sessions SET template_id = NULL WHERE gym_id = ? AND template_id = ?;

-- name: DeleteSessionRow :exec
DELETE FROM sessions WHERE gym_id = ? AND id = ?;

-- name: ListTemplateFutureSessions :many
SELECT * FROM sessions WHERE gym_id = ? AND template_id = ? AND starts_at > ? ORDER BY starts_at, id;

-- name: ListTemplateFutureSessionsForUpdate :many
SELECT * FROM sessions WHERE gym_id = ? AND template_id = ? AND starts_at > ? ORDER BY starts_at, id FOR UPDATE;

-- name: ListActivityFutureSessionsForUpdate :many
SELECT * FROM sessions WHERE gym_id = ? AND activity_id = ? AND starts_at > ? ORDER BY starts_at, id FOR UPDATE;

-- name: ListScheduleFutureSessionsForUpdate :many
SELECT * FROM sessions WHERE gym_id = ? AND schedule_id = ? AND starts_at > ? ORDER BY starts_at, id FOR UPDATE;

-- name: ListWeekSessions :many
SELECT * FROM sessions
WHERE gym_id = ? AND schedule_id = ? AND starts_at >= ? AND starts_at < ?
ORDER BY starts_at, id;

-- name: ListGymActivities :many
SELECT * FROM activities WHERE gym_id = ?;

-- name: CountSessionBookingRows :one
-- Any status: a session with booking history is cancelled instead of deleted.
SELECT COUNT(*) FROM bookings WHERE gym_id = ? AND session_id = ?;

-- name: CountBookedBySessions :many
SELECT session_id, COUNT(*) AS n FROM bookings
WHERE gym_id = sqlc.arg(gym_id) AND status = 'booked' AND session_id IN (sqlc.slice(ids))
GROUP BY session_id;

-- name: CountGymFutureSessions :one
-- Classes still to come (a time zone change would move them off their local time).
SELECT COUNT(*) FROM sessions WHERE gym_id = ? AND status = 'scheduled' AND starts_at > ?;
