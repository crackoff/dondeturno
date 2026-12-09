-- name: GetUserByID :one
SELECT * FROM users WHERE id = ?;

-- name: GetUserByPhone :one
SELECT * FROM users WHERE phone_e164 = ?;

-- name: UpsertUserByPhone :execlastid
-- Returns the id of the new or existing user with this phone.
INSERT INTO users (phone_e164) VALUES (?)
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

-- name: SetUserLocale :exec
UPDATE users SET locale = ? WHERE id = ?;

-- name: SetUserPlatformOwner :exec
UPDATE users SET is_platform_owner = ? WHERE id = ?;

-- name: SetUserLastLogin :exec
UPDATE users SET last_login_at = ? WHERE id = ?;

-- name: SetUserPhotoKey :exec
UPDATE users SET photo_key = ? WHERE id = ?;

-- name: LockUser :one
-- Serializes bookings per person (all gyms), see §7.
SELECT id FROM users WHERE id = ? FOR UPDATE;
