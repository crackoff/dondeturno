-- Operations: cleanup job (internal/jobs/cleanup.go).

-- name: OpsDeleteStaleLoginTokens :execrows
-- Expired links, and used or revoked ones older than done_before.
DELETE FROM login_tokens
WHERE expires_at < sqlc.arg(now) OR used_at < sqlc.arg(done_before) OR revoked_at < sqlc.arg(done_before)
LIMIT 1000;

-- name: OpsDeleteOldSMS :execrows
-- Sent SMS older than sent_before, failed ones created before failed_before.
DELETE FROM sms_outbox
WHERE (status = 'sent' AND sent_at < sqlc.arg(sent_before))
   OR (status = 'failed' AND created_at < sqlc.arg(failed_before))
LIMIT 1000;
