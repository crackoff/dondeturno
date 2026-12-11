-- name: GetUserByID :one
SELECT * FROM users WHERE id = ?;

-- name: GetUserByPhone :one
SELECT * FROM users WHERE phone_e164 = CAST(sqlc.arg(phone_e164) AS CHAR);

-- name: UpsertUserByPhone :execlastid
-- Returns the id of the new or existing user with this phone.
INSERT INTO users (phone_e164) VALUES (CAST(sqlc.arg(phone_e164) AS CHAR))
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = CAST(sqlc.arg(email) AS CHAR);

-- name: UpsertUserByEmail :execlastid
-- Returns the id of the new or existing user with this email (lowercase).
INSERT INTO users (email) VALUES (CAST(sqlc.arg(email) AS CHAR))
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

-- name: SetUserEmailVerified :exec
-- Opening an email link or a verified Google account proves the address.
UPDATE users SET email_verified_at = ? WHERE id = ? AND email_verified_at IS NULL;

-- name: SetUserEmailIfEmpty :exec
-- A phone user who signs in with Google gets the verified address, unless another user already has it.
UPDATE users SET email = sqlc.arg(email), email_verified_at = sqlc.arg(verified_at)
WHERE id = sqlc.arg(id) AND email IS NULL;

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
