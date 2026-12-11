-- name: EnqueueSMS :execlastid
-- gym_id: the gym that sends an invite (NULL for sign-in links).
INSERT INTO sms_outbox (gym_id, phone_e164, body, next_attempt_at, created_at) VALUES (?, ?, ?, ?, ?);

-- name: CountRecentInvitesForGym :one
-- Invite SMS a gym queued or sent since a time (failed ones excluded). Daily cap per school.
SELECT COUNT(*) FROM sms_outbox
WHERE gym_id = sqlc.arg(gym_id) AND created_at > sqlc.arg(since) AND status <> 'failed';

-- name: CountRecentSMSForPhone :one
-- Messages queued or sent to a phone since a time (failed ones never reached it). Daily cap.
SELECT COUNT(*) FROM sms_outbox
WHERE phone_e164 = sqlc.arg(phone_e164) AND created_at > sqlc.arg(since) AND status <> 'failed';

-- name: CountSentInvitesForGym :one
-- Invite SMS a gym got delivered since a time. Daily cap per school, checked again right before sending (the
-- single worker makes it exact even when invites were queued concurrently).
SELECT COUNT(*) FROM sms_outbox
WHERE gym_id = sqlc.arg(gym_id) AND status = 'sent' AND sent_at > sqlc.arg(since);

-- name: CountSentSMSForPhone :one
-- Messages delivered to a phone since a time. Daily cap, checked again right before sending.
SELECT COUNT(*) FROM sms_outbox
WHERE phone_e164 = sqlc.arg(phone_e164) AND status = 'sent' AND sent_at > sqlc.arg(since);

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
