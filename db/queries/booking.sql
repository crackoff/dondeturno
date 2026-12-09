-- Bookings (§7), student calendar, roster.

-- name: GetMembershipStatusShared :one
-- Read under a shared lock so a concurrent hold waits for the booking (or the other way round).
SELECT status FROM memberships WHERE gym_id = ? AND id = ? LOCK IN SHARE MODE;

-- name: GetGymStatusShared :one
SELECT status FROM gyms WHERE id = ? LOCK IN SHARE MODE;

-- name: HasScheduleAccess :one
SELECT COUNT(*) FROM schedule_access WHERE gym_id = ? AND schedule_id = ? AND membership_id = ?;

-- name: CountBooked :one
SELECT COUNT(*) FROM bookings WHERE gym_id = ? AND session_id = ? AND status = 'booked';

-- name: GetActiveBookingForUpdate :one
SELECT * FROM bookings
WHERE gym_id = ? AND session_id = ? AND membership_id = ? AND status = 'booked'
FOR UPDATE;

-- name: FindUserOverlap :one
-- First booked class of the user (any gym) overlapping [starts_at, ends_at), other than exclude_id.
SELECT b.id, b.session_id, b.starts_at, b.ends_at, a.name AS activity_name, g.name AS gym_name
FROM bookings b
JOIN sessions s ON s.id = b.session_id
JOIN activities a ON a.id = s.activity_id
JOIN gyms g ON g.id = b.gym_id
WHERE b.user_id = sqlc.arg(user_id) AND b.status = 'booked'
  AND b.starts_at < sqlc.arg(ends_at) AND b.ends_at > sqlc.arg(starts_at)
  AND b.id <> sqlc.arg(exclude_id)
ORDER BY b.starts_at, b.id
LIMIT 1;

-- name: ListUserBookedBetween :many
-- Booked classes of the user (any gym) overlapping [from, to): conflicts in the calendar.
SELECT b.id, b.session_id, b.starts_at, b.ends_at, a.name AS activity_name, g.name AS gym_name
FROM bookings b
JOIN sessions s ON s.id = b.session_id
JOIN activities a ON a.id = s.activity_id
JOIN gyms g ON g.id = b.gym_id
WHERE b.user_id = sqlc.arg(user_id) AND b.status = 'booked'
  AND b.starts_at < sqlc.arg(to_at) AND b.ends_at > sqlc.arg(from_at)
ORDER BY b.starts_at, b.id;

-- name: InsertBooking :execlastid
INSERT INTO bookings (gym_id, session_id, membership_id, user_id, starts_at, ends_at, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?);

-- name: CancelBookingRow :exec
UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = ? WHERE gym_id = ? AND id = ?;

-- name: CancelSessionBookings :execrows
UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?
WHERE gym_id = ? AND session_id = ? AND status = 'booked';

-- name: MoveSessionBookings :exec
UPDATE bookings SET starts_at = ?, ends_at = ? WHERE gym_id = ? AND session_id = ? AND status = 'booked';

-- name: ListSessionBooked :many
SELECT b.id, b.user_id, b.membership_id, b.starts_at, b.ends_at, m.full_name
FROM bookings b
JOIN memberships m ON m.gym_id = b.gym_id AND m.id = b.membership_id
WHERE b.gym_id = ? AND b.session_id = ? AND b.status = 'booked'
ORDER BY b.created_at, b.id;

-- name: ListBookedUsersForSessions :many
SELECT DISTINCT user_id FROM bookings
WHERE gym_id = sqlc.arg(gym_id) AND status = 'booked' AND session_id IN (sqlc.slice(ids))
ORDER BY user_id;

-- name: ListCalendarSessions :many
-- Published, scheduled sessions the student has access to, starting in [from, to).
SELECT s.id, s.schedule_id, sc.name AS schedule_name, s.starts_at, s.ends_at, s.capacity,
       a.id AS activity_id, a.name AS activity_name, a.color AS activity_color,
       CAST((SELECT COUNT(*) FROM bookings b WHERE b.session_id = s.id AND b.status = 'booked') AS SIGNED) AS booked_count,
       CAST((SELECT COUNT(*) FROM bookings b2 WHERE b2.session_id = s.id AND b2.status = 'booked' AND b2.membership_id = sqlc.arg(membership_id)) AS SIGNED) AS mine
FROM sessions s
JOIN schedules sc ON sc.gym_id = s.gym_id AND sc.id = s.schedule_id
JOIN schedule_access sa ON sa.schedule_id = s.schedule_id AND sa.membership_id = sqlc.arg(membership_id)
JOIN activities a ON a.gym_id = s.gym_id AND a.id = s.activity_id
WHERE s.gym_id = sqlc.arg(gym_id) AND sc.status = 'published' AND s.status = 'scheduled'
  AND s.starts_at >= sqlc.arg(from_at) AND s.starts_at < sqlc.arg(to_at)
ORDER BY s.starts_at, s.id;

-- name: GetCalendarSession :one
-- One session in the calendar shape (after booking / cancelling).
SELECT s.id, s.schedule_id, sc.name AS schedule_name, s.starts_at, s.ends_at, s.capacity, s.status,
       a.id AS activity_id, a.name AS activity_name, a.color AS activity_color,
       CAST((SELECT COUNT(*) FROM bookings b WHERE b.session_id = s.id AND b.status = 'booked') AS SIGNED) AS booked_count,
       CAST((SELECT COUNT(*) FROM bookings b2 WHERE b2.session_id = s.id AND b2.status = 'booked' AND b2.membership_id = sqlc.arg(membership_id)) AS SIGNED) AS mine
FROM sessions s
JOIN schedules sc ON sc.gym_id = s.gym_id AND sc.id = s.schedule_id
JOIN activities a ON a.gym_id = s.gym_id AND a.id = s.activity_id
WHERE s.gym_id = sqlc.arg(gym_id) AND s.id = sqlc.arg(id);

-- name: GetCalendarSessionAccess :one
-- Whether the student may see the session in the calendar (published schedule + access).
SELECT sc.status AS schedule_status,
       CAST((SELECT COUNT(*) FROM schedule_access sa WHERE sa.schedule_id = s.schedule_id AND sa.membership_id = sqlc.arg(membership_id)) AS SIGNED) AS has_access
FROM sessions s
JOIN schedules sc ON sc.gym_id = s.gym_id AND sc.id = s.schedule_id
WHERE s.gym_id = sqlc.arg(gym_id) AND s.id = sqlc.arg(id);

-- name: ListMyUpcomingBookings :many
SELECT b.id, b.session_id, b.starts_at, b.ends_at, b.status, s.status AS session_status,
       s.schedule_id, sc.name AS schedule_name, a.id AS activity_id, a.name AS activity_name, a.color AS activity_color
FROM bookings b
JOIN sessions s ON s.gym_id = b.gym_id AND s.id = b.session_id
JOIN schedules sc ON sc.gym_id = s.gym_id AND sc.id = s.schedule_id
JOIN activities a ON a.gym_id = s.gym_id AND a.id = s.activity_id
WHERE b.gym_id = ? AND b.membership_id = ? AND b.status = 'booked' AND b.ends_at > ?
ORDER BY b.starts_at, b.id;

-- name: ListMyBookings :many
SELECT b.id, b.session_id, b.starts_at, b.ends_at, b.status, s.status AS session_status,
       s.schedule_id, sc.name AS schedule_name, a.id AS activity_id, a.name AS activity_name, a.color AS activity_color
FROM bookings b
JOIN sessions s ON s.gym_id = b.gym_id AND s.id = b.session_id
JOIN schedules sc ON sc.gym_id = s.gym_id AND sc.id = s.schedule_id
JOIN activities a ON a.gym_id = s.gym_id AND a.id = s.activity_id
WHERE b.gym_id = ? AND b.membership_id = ?
ORDER BY b.starts_at DESC, b.id DESC
LIMIT 200;

-- name: ListRoster :many
SELECT b.id, b.membership_id, b.created_at, m.full_name, m.status AS membership_status, u.phone_e164, u.photo_key
FROM bookings b
JOIN memberships m ON m.gym_id = b.gym_id AND m.id = b.membership_id
JOIN users u ON u.id = b.user_id
WHERE b.gym_id = ? AND b.session_id = ? AND b.status = 'booked'
ORDER BY b.created_at, b.id;

-- name: ListSessionAccessMemberships :many
-- Seed and tests: memberships with access to a schedule.
SELECT membership_id FROM schedule_access WHERE gym_id = ? AND schedule_id = ? ORDER BY membership_id;
