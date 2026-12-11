-- Paid school logo (docs/ARCHITECTURE.md §17): Paddle Billing subscriptions and processed webhook events.
-- A gym's logo (gyms.logo_key, kept when payment lapses) is shown only while one of its subscriptions is paid:
-- status active, trialing or past_due (Paddle's dunning grace), or canceled with current_period_end in the future.

-- +goose Up
CREATE TABLE gym_subscriptions (
  id                      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id                  BIGINT UNSIGNED NOT NULL,
  paddle_subscription_id  VARCHAR(64)  NOT NULL,
  paddle_customer_id      VARCHAR(64)  NOT NULL DEFAULT '',
  status                  VARCHAR(20)  NOT NULL,
  current_period_end      DATETIME(3)  NULL,
  cancel_at_period_end    BOOLEAN      NOT NULL DEFAULT FALSE,
  ended_at                DATETIME(3)  NULL,
  paddle_updated_at       DATETIME(6)  NOT NULL,  -- microseconds, as Paddle sends them: orders updates in one millisecond
  created_at              DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at              DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_gym_subscriptions_paddle (paddle_subscription_id),
  KEY ix_gym_subscriptions_gym (gym_id),
  CONSTRAINT fk_gym_subscriptions_gym FOREIGN KEY (gym_id) REFERENCES gyms (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE paddle_events (
  event_id     VARCHAR(64)  NOT NULL,
  event_type   VARCHAR(64)  NOT NULL,
  occurred_at  DATETIME(3)  NOT NULL,
  received_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- +goose Down
DROP TABLE paddle_events;
DROP TABLE gym_subscriptions;
