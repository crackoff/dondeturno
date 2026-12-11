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

-- name: OpsDeleteOldEmail :execrows
-- Sent emails older than sent_before, failed ones created before failed_before.
DELETE FROM email_outbox
WHERE (status = 'sent' AND sent_at < sqlc.arg(sent_before))
   OR (status = 'failed' AND created_at < sqlc.arg(failed_before))
LIMIT 1000;

-- name: OpsDeleteUnusedEmailUsers :execrows
-- Users made by an email-link request whose link was never opened: no phone, unverified email, no live link
-- (runs after the stale tokens are deleted), nothing attached.
DELETE FROM users
WHERE users.phone_e164 IS NULL AND users.email_verified_at IS NULL AND users.is_platform_owner = FALSE
  AND users.created_at < sqlc.arg(before)
  AND NOT EXISTS (SELECT 1 FROM login_tokens t WHERE t.user_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM user_identities i WHERE i.user_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM gyms g WHERE g.created_by = users.id)
  AND NOT EXISTS (SELECT 1 FROM legal_acceptances a WHERE a.user_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM audit_log l WHERE l.actor_user_id = users.id)
LIMIT 1000;
