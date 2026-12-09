-- name: EnqueueSMS :execlastid
INSERT INTO sms_outbox (phone_e164, body, next_attempt_at) VALUES (?, ?, ?);

-- name: ClaimDueSMS :many
SELECT * FROM sms_outbox
WHERE status = 'pending' AND next_attempt_at <= ?
ORDER BY id
LIMIT ?
FOR UPDATE SKIP LOCKED;

-- name: LeaseSMS :exec
-- Bumps attempts and hides the row until the lease ends (crash safety).
UPDATE sms_outbox SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ?;

-- name: MarkSMSSent :exec
UPDATE sms_outbox SET status = 'sent', sent_at = ?, provider_msg_id = ?, error = NULL WHERE id = ?;

-- name: MarkSMSRetry :exec
UPDATE sms_outbox SET next_attempt_at = ?, error = ? WHERE id = ?;

-- name: MarkSMSFailed :exec
UPDATE sms_outbox SET status = 'failed', error = ? WHERE id = ?;

-- name: GetSMS :one
SELECT * FROM sms_outbox WHERE id = ?;

-- name: ListSMSForPhone :many
SELECT * FROM sms_outbox WHERE phone_e164 = ? ORDER BY id;
