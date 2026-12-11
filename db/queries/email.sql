-- Email outbox (internal/email), built like sms_outbox.

-- name: EnqueueEmail :execlastid
INSERT INTO email_outbox (to_email, subject, text_body, html_body, next_attempt_at, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?);

-- name: CountRecentEmailForAddress :one
-- Messages queued or sent to an address since a time (failed ones never reached it). Daily cap.
SELECT COUNT(*) FROM email_outbox
WHERE to_email = sqlc.arg(to_email) AND created_at > sqlc.arg(since) AND status <> 'failed';

-- name: ClaimDueEmail :many
SELECT * FROM email_outbox
WHERE status = 'pending' AND next_attempt_at <= ?
ORDER BY id
LIMIT ?
FOR UPDATE SKIP LOCKED;

-- name: LeaseEmail :exec
-- Bumps attempts and hides the row until the lease ends (crash safety).
UPDATE email_outbox SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ?;

-- name: MarkEmailSent :exec
UPDATE email_outbox SET status = 'sent', sent_at = ?, provider_msg_id = ?, error = NULL WHERE id = ?;

-- name: MarkEmailRetry :exec
UPDATE email_outbox SET next_attempt_at = ?, error = ? WHERE id = ?;

-- name: MarkEmailFailed :exec
UPDATE email_outbox SET status = 'failed', error = ? WHERE id = ?;

-- name: GetEmail :one
SELECT * FROM email_outbox WHERE id = ?;

-- name: ListEmailForAddress :many
SELECT * FROM email_outbox WHERE to_email = ? ORDER BY id;
