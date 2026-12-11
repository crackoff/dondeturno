-- name: CreateLoginToken :execlastid
INSERT INTO login_tokens (user_id, gym_id, code_hash, purpose, expires_at) VALUES (?, ?, ?, ?, ?);

-- name: GetLoginTokenByHashForUpdate :one
SELECT * FROM login_tokens WHERE code_hash = ? FOR UPDATE;

-- name: MarkLoginTokenUsed :exec
UPDATE login_tokens SET used_at = ? WHERE id = ?;

-- name: RevokeUnusedInvites :exec
-- "Reenviar link": older unused invite links of the user from the same gym stop working (another gym's invite
-- to the same person stays valid).
UPDATE login_tokens SET revoked_at = sqlc.arg(now)
WHERE user_id = sqlc.arg(user_id) AND gym_id = sqlc.arg(gym_id) AND purpose = 'invite' AND used_at IS NULL AND revoked_at IS NULL;

-- name: CreateAuthSession :execlastid
INSERT INTO auth_sessions (user_id, token_hash, created_at, last_seen_at, expires_at, user_agent)
VALUES (?, ?, ?, ?, ?, ?);

-- name: GetAuthSessionByHash :one
SELECT sqlc.embed(s), sqlc.embed(u)
FROM auth_sessions s
JOIN users u ON u.id = s.user_id
WHERE s.token_hash = ? AND s.expires_at > ?;

-- name: TouchAuthSession :exec
UPDATE auth_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?;

-- name: DeleteAuthSessionByHash :exec
DELETE FROM auth_sessions WHERE token_hash = ?;

-- name: DeleteExpiredAuthSessions :execrows
DELETE FROM auth_sessions WHERE expires_at < ? LIMIT 1000;

-- name: DeleteExpiredLoginTokens :execrows
DELETE FROM login_tokens WHERE expires_at < ? LIMIT 1000;
