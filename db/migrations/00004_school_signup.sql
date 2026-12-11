-- Public school sign-up (docs/ARCHITECTURE.md §5.3, §6.2).
-- School staff sign in with Google or an email link; students keep the SMS link. A user may now have only an
-- email (no phone). Schools register themselves (gyms.origin = 'self'), accepting the Terms and the Privacy Policy.
-- Email goes out through email_outbox (like sms_outbox); invite SMS carry their gym for the daily cap per school.

-- +goose Up
ALTER TABLE users
  MODIFY phone_e164 VARCHAR(16) NULL,
  ADD COLUMN email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER phone_e164,
  ADD COLUMN email_verified_at DATETIME(3) NULL AFTER email,
  ADD UNIQUE KEY uq_users_email (email);

-- Sign-in identities from OAuth providers ('google' now; more later). provider_user_id is the provider's stable
-- subject id, compared byte for byte.
CREATE TABLE user_identities (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id           BIGINT UNSIGNED NOT NULL,
  provider          VARCHAR(20)  NOT NULL,
  provider_user_id  VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email             VARCHAR(254) NULL,
  name              VARCHAR(120) NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_login_at     DATETIME(3)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_identities_provider_user (provider, provider_user_id),
  KEY ix_user_identities_user (user_id),
  CONSTRAINT fk_user_identities_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- 'email': sign-in link sent by email (15 minutes, single use), redeemed on the same /l/{code} page.
ALTER TABLE login_tokens MODIFY purpose ENUM('invite','login','email') NOT NULL;

-- origin: 'platform' = created by the platform owner, 'self' = registered by the school. created_by: who made it.
ALTER TABLE gyms
  ADD COLUMN origin ENUM('platform','self') NOT NULL DEFAULT 'platform' AFTER status,
  ADD COLUMN created_by BIGINT UNSIGNED NULL AFTER origin,
  ADD KEY ix_gyms_created_by (created_by),
  ADD CONSTRAINT fk_gyms_created_by FOREIGN KEY (created_by) REFERENCES users (id);

-- Acceptance of the Terms and the Privacy Policy (document versions = their publication dates).
CREATE TABLE legal_acceptances (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          BIGINT UNSIGNED NOT NULL,
  gym_id           BIGINT UNSIGNED NULL,
  terms_version    VARCHAR(20) NOT NULL,
  privacy_version  VARCHAR(20) NOT NULL,
  accepted_at      DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY ix_legal_acceptances_user (user_id),
  KEY ix_legal_acceptances_gym (gym_id),
  CONSTRAINT fk_legal_acceptances_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_legal_acceptances_gym  FOREIGN KEY (gym_id)  REFERENCES gyms (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- gym_id: set on invite SMS (the gym that sends them), for the daily invite cap per school.
ALTER TABLE sms_outbox
  ADD COLUMN gym_id BIGINT UNSIGNED NULL AFTER id,
  ADD KEY ix_sms_outbox_gym_created (gym_id, created_at),
  ADD CONSTRAINT fk_sms_outbox_gym FOREIGN KEY (gym_id) REFERENCES gyms (id) ON DELETE SET NULL;

-- expires_at: when the message is useless (a sign-in link's expiry); the worker never sends or retries past it.
CREATE TABLE email_outbox (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  to_email         VARCHAR(254) NOT NULL,
  subject          VARCHAR(200) NOT NULL,
  text_body        TEXT         NOT NULL,
  html_body        MEDIUMTEXT   NOT NULL,
  status           ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
  attempts         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at       DATETIME(3)  NULL,
  provider_msg_id  VARCHAR(100) NULL,
  error            VARCHAR(500) NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  sent_at          DATETIME(3)  NULL,
  PRIMARY KEY (id),
  KEY ix_email_outbox_status_next (status, next_attempt_at),
  KEY ix_email_outbox_to_created (to_email, created_at),
  KEY ix_email_outbox_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- +goose Down
-- Needs no email-only users left (phone_e164 becomes NOT NULL again).
DROP TABLE email_outbox;

ALTER TABLE sms_outbox
  DROP FOREIGN KEY fk_sms_outbox_gym,
  DROP KEY ix_sms_outbox_gym_created,
  DROP COLUMN gym_id;

DROP TABLE legal_acceptances;

ALTER TABLE gyms
  DROP FOREIGN KEY fk_gyms_created_by,
  DROP KEY ix_gyms_created_by,
  DROP COLUMN created_by,
  DROP COLUMN origin;

DELETE FROM login_tokens WHERE purpose = 'email';
ALTER TABLE login_tokens MODIFY purpose ENUM('invite','login') NOT NULL;

DROP TABLE user_identities;

ALTER TABLE users
  DROP KEY uq_users_email,
  DROP COLUMN email_verified_at,
  DROP COLUMN email,
  MODIFY phone_e164 VARCHAR(16) NOT NULL;
