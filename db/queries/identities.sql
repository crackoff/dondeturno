-- OAuth sign-in identities (internal/auth): one row per (provider, provider subject id).

-- name: GetIdentity :one
SELECT * FROM user_identities WHERE provider = ? AND provider_user_id = ?;

-- name: CreateIdentity :execlastid
INSERT INTO user_identities (user_id, provider, provider_user_id, email, name, last_login_at) VALUES (?, ?, ?, ?, ?, ?);

-- name: TouchIdentity :exec
-- Keeps the provider's email and name current on every sign-in.
UPDATE user_identities SET email = ?, name = ?, last_login_at = ? WHERE id = ?;

-- name: GetUserIdentityName :one
-- The person's name from their latest provider sign-in (no rows if none): the owner's name on a new school.
SELECT name FROM user_identities
WHERE user_id = ? AND name IS NOT NULL AND name <> ''
ORDER BY last_login_at DESC, id DESC
LIMIT 1;
