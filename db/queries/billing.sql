-- Paid school logo: Paddle subscriptions and processed webhook events (internal/billing).

-- name: GetGymSubscriptionByPaddleID :one
SELECT * FROM gym_subscriptions WHERE paddle_subscription_id = ?;

-- name: ListGymSubscriptions :many
SELECT * FROM gym_subscriptions WHERE gym_id = ? ORDER BY paddle_updated_at DESC, id DESC;

-- name: ListGymSubscriptionsForUser :many
-- Subscriptions of every gym the user belongs to (for the logos in GET /me).
SELECT * FROM gym_subscriptions
WHERE gym_id IN (SELECT m.gym_id FROM memberships m WHERE m.user_id = ?)
ORDER BY gym_id, paddle_updated_at DESC, id DESC;

-- name: ListAllGymSubscriptions :many
SELECT * FROM gym_subscriptions ORDER BY gym_id, paddle_updated_at DESC, id DESC;

-- name: UpsertGymSubscription :exec
-- Saves a subscription as Paddle reported it. Webhooks can arrive out of order, so an older payload
-- (paddle_updated_at) never overwrites a newer one. paddle_updated_at is assigned last: MariaDB evaluates the
-- assignments left to right, so the conditions above still compare with the stored value.
INSERT INTO gym_subscriptions
  (gym_id, paddle_subscription_id, paddle_customer_id, status, current_period_end, cancel_at_period_end, ended_at, paddle_updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE
  paddle_customer_id   = IF(VALUES(paddle_updated_at) >= paddle_updated_at, VALUES(paddle_customer_id), paddle_customer_id),
  status               = IF(VALUES(paddle_updated_at) >= paddle_updated_at, VALUES(status), status),
  current_period_end   = IF(VALUES(paddle_updated_at) >= paddle_updated_at, VALUES(current_period_end), current_period_end),
  cancel_at_period_end = IF(VALUES(paddle_updated_at) >= paddle_updated_at, VALUES(cancel_at_period_end), cancel_at_period_end),
  ended_at             = IF(VALUES(paddle_updated_at) >= paddle_updated_at, VALUES(ended_at), ended_at),
  paddle_updated_at    = GREATEST(paddle_updated_at, VALUES(paddle_updated_at));

-- name: PaddleEventSeen :one
SELECT COUNT(*) FROM paddle_events WHERE event_id = ?;

-- name: InsertPaddleEvent :execrows
-- 0 rows: the event was already processed (Paddle retries and may deliver twice).
INSERT IGNORE INTO paddle_events (event_id, event_type, occurred_at) VALUES (?, ?, ?);

-- name: SetGymLogoKey :exec
UPDATE gyms SET logo_key = ? WHERE id = ?;
