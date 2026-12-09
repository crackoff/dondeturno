-- People: students of a gym (internal/people). Every query takes gym_id.

-- name: PeopleListStudents :many
-- Filters: status (NULL = all), name_like (NULL = no search; LIKE pattern, accent-insensitive by collation)
-- or phone_like / phone_like2 (digit patterns on the E.164), schedule_id (NULL = all).
SELECT sqlc.embed(m), u.phone_e164, u.photo_key, u.last_login_at
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.gym_id = sqlc.arg(gym_id) AND m.role = 'student'
  AND (sqlc.narg(status) IS NULL OR m.status = sqlc.narg(status))
  AND (sqlc.narg(name_like) IS NULL OR m.full_name LIKE sqlc.narg(name_like)
       OR u.phone_e164 LIKE sqlc.arg(phone_like) OR u.phone_e164 LIKE sqlc.arg(phone_like2))
  AND (sqlc.narg(schedule_id) IS NULL OR EXISTS (
       SELECT 1 FROM schedule_access sa
       WHERE sa.gym_id = m.gym_id AND sa.membership_id = m.id AND sa.schedule_id = sqlc.narg(schedule_id)))
ORDER BY m.full_name, m.id
LIMIT ? OFFSET ?;

-- name: PeopleCountStudents :one
-- Same filters as PeopleListStudents without status (for the filter chips).
SELECT COUNT(*) AS all_count,
       COUNT(CASE WHEN m.status = 'active' THEN 1 END) AS active_count,
       COUNT(CASE WHEN m.status = 'hold' THEN 1 END) AS hold_count
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.gym_id = sqlc.arg(gym_id) AND m.role = 'student'
  AND (sqlc.narg(name_like) IS NULL OR m.full_name LIKE sqlc.narg(name_like)
       OR u.phone_e164 LIKE sqlc.arg(phone_like) OR u.phone_e164 LIKE sqlc.arg(phone_like2))
  AND (sqlc.narg(schedule_id) IS NULL OR EXISTS (
       SELECT 1 FROM schedule_access sa
       WHERE sa.gym_id = m.gym_id AND sa.membership_id = m.id AND sa.schedule_id = sqlc.narg(schedule_id)));

-- name: PeopleGetStudent :one
SELECT sqlc.embed(m), u.phone_e164, u.photo_key, u.last_login_at
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.gym_id = ? AND m.id = ? AND m.role = 'student';

-- name: PeopleGetStudentForUpdate :one
SELECT * FROM memberships WHERE gym_id = ? AND id = ? AND role = 'student' FOR UPDATE;

-- name: PeopleListStudentSchedules :many
SELECT sa.membership_id, s.id, s.name
FROM schedule_access sa
JOIN schedules s ON s.gym_id = sa.gym_id AND s.id = sa.schedule_id
WHERE sa.gym_id = sqlc.arg(gym_id) AND sa.membership_id IN (sqlc.slice(membership_ids))
ORDER BY s.valid_from, s.name, s.id;

-- name: PeopleCountUpcomingBookings :many
SELECT membership_id, COUNT(*) AS n
FROM bookings
WHERE gym_id = sqlc.arg(gym_id) AND membership_id IN (sqlc.slice(membership_ids))
  AND status = 'booked' AND starts_at > sqlc.arg(now)
GROUP BY membership_id;

-- name: PeopleScheduleIDsInGym :many
SELECT id FROM schedules WHERE gym_id = sqlc.arg(gym_id) AND id IN (sqlc.slice(ids));

-- name: PeopleClearScheduleAccess :exec
DELETE FROM schedule_access WHERE gym_id = ? AND membership_id = ?;

-- name: PeopleCopyScheduleAccess :exec
INSERT IGNORE INTO schedule_access (gym_id, schedule_id, membership_id)
SELECT sa.gym_id, sa.schedule_id, sqlc.arg(to_membership_id) FROM schedule_access sa
WHERE sa.gym_id = sqlc.arg(gym_id) AND sa.membership_id = sqlc.arg(from_membership_id);

-- name: PeopleCancelFutureBookings :execrows
-- Hold with "cancel future bookings": booked sessions of this membership that have not started.
UPDATE bookings SET status = 'cancelled', cancelled_at = sqlc.arg(cancelled_at), cancelled_by = sqlc.arg(actor_user_id)
WHERE gym_id = sqlc.arg(gym_id) AND membership_id = sqlc.arg(membership_id)
  AND status = 'booked' AND starts_at > sqlc.arg(now);

-- name: PeopleCountBookingRows :one
SELECT COUNT(*) FROM bookings WHERE gym_id = ? AND membership_id = ?;

-- name: PeopleMoveBookings :exec
-- Phone change of a student with bookings: the bookings follow the new membership (and its user).
UPDATE bookings SET membership_id = sqlc.arg(to_membership_id), user_id = sqlc.arg(to_user_id)
WHERE gym_id = sqlc.arg(gym_id) AND membership_id = sqlc.arg(from_membership_id);

-- name: PeopleSetMembershipUser :exec
UPDATE memberships SET user_id = ?, first_login_at = NULL WHERE gym_id = ? AND id = ?;

-- name: PeopleCreateMembershipCopy :execlastid
INSERT INTO memberships (gym_id, user_id, role, full_name, status, hold_since, invited_at)
VALUES (?, ?, ?, ?, ?, ?, ?);

-- name: PeopleDeleteMembership :exec
DELETE FROM memberships WHERE gym_id = ? AND id = ?;
