-- DondeTurno schema v1 (docs/ARCHITECTURE.md §6.2).
-- All times are UTC DATETIME(3); the connection forces time_zone = '+00:00'.
-- Child tables reference parents by (gym_id, id) so a row can never point into another gym.

-- +goose Up

CREATE TABLE gyms (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug        VARCHAR(50)  NOT NULL,
  name        VARCHAR(120) NOT NULL,
  country     ENUM('UY','AR','BR') NOT NULL,
  timezone    VARCHAR(64)  NOT NULL,
  color       CHAR(7)      NOT NULL DEFAULT '#0A6E69',
  logo_key    VARCHAR(200) NULL,
  status      ENUM('active','suspended') NOT NULL DEFAULT 'active',
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_gyms_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE users (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone_e164         VARCHAR(16)  NOT NULL,
  photo_key          VARCHAR(200) NULL,
  locale             ENUM('es','en') NOT NULL DEFAULT 'es',
  is_platform_owner  BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_login_at      DATETIME(3)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_phone (phone_e164)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE memberships (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id          BIGINT UNSIGNED NOT NULL,
  user_id         BIGINT UNSIGNED NOT NULL,
  role            ENUM('student','teacher','admin') NOT NULL,
  full_name       VARCHAR(120) NOT NULL DEFAULT '',
  status          ENUM('active','hold') NOT NULL DEFAULT 'active',
  hold_since      DATETIME(3)  NULL,
  invited_at      DATETIME(3)  NULL,
  first_login_at  DATETIME(3)  NULL,
  created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_memberships_gym_user_role (gym_id, user_id, role),
  UNIQUE KEY uq_memberships_gym_id (gym_id, id),
  UNIQUE KEY uq_memberships_id_user (id, user_id),
  KEY ix_memberships_user (user_id),
  KEY ix_memberships_gym_role_name (gym_id, role, full_name),
  CONSTRAINT fk_memberships_gym  FOREIGN KEY (gym_id)  REFERENCES gyms (id),
  CONSTRAINT fk_memberships_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE activities (
  id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id                BIGINT UNSIGNED NOT NULL,
  name                  VARCHAR(80) NOT NULL,
  color                 CHAR(7)     NOT NULL,
  default_duration_min  SMALLINT UNSIGNED NOT NULL,
  default_capacity      SMALLINT UNSIGNED NOT NULL,
  active                BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at            DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_activities_gym_id (gym_id, id),
  KEY ix_activities_gym_name (gym_id, name),
  CONSTRAINT fk_activities_gym FOREIGN KEY (gym_id) REFERENCES gyms (id),
  CONSTRAINT ck_activities_duration CHECK (default_duration_min > 0),
  CONSTRAINT ck_activities_capacity CHECK (default_capacity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE schedules (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id        BIGINT UNSIGNED NOT NULL,
  name          VARCHAR(120) NOT NULL,
  valid_from    DATE         NOT NULL,
  valid_to      DATE         NOT NULL,
  status        ENUM('draft','published') NOT NULL DEFAULT 'draft',
  published_at  DATETIME(3)  NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_schedules_gym_id (gym_id, id),
  CONSTRAINT fk_schedules_gym FOREIGN KEY (gym_id) REFERENCES gyms (id),
  CONSTRAINT ck_schedules_range CHECK (valid_to >= valid_from)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE schedule_access (
  gym_id         BIGINT UNSIGNED NOT NULL,
  schedule_id    BIGINT UNSIGNED NOT NULL,
  membership_id  BIGINT UNSIGNED NOT NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (schedule_id, membership_id),
  KEY ix_schedule_access_member (gym_id, membership_id),
  KEY ix_schedule_access_schedule (gym_id, schedule_id),
  CONSTRAINT fk_schedule_access_schedule FOREIGN KEY (gym_id, schedule_id)
    REFERENCES schedules (gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_schedule_access_membership FOREIGN KEY (gym_id, membership_id)
    REFERENCES memberships (gym_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- Weekly repeat. weekday: 1 = Monday … 7 = Sunday. start_local is gym-local wall time.
-- expanded_until: last local date already expanded into sessions (NULL = never).
CREATE TABLE session_templates (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id          BIGINT UNSIGNED NOT NULL,
  schedule_id     BIGINT UNSIGNED NOT NULL,
  activity_id     BIGINT UNSIGNED NOT NULL,
  weekday         TINYINT UNSIGNED NOT NULL,
  start_local     TIME         NOT NULL,
  duration_min    SMALLINT UNSIGNED NOT NULL,
  capacity        SMALLINT UNSIGNED NOT NULL,
  valid_from      DATE         NOT NULL,
  valid_to        DATE         NOT NULL,
  expanded_until  DATE         NULL,
  created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_session_templates_gym_id (gym_id, id),
  KEY ix_session_templates_schedule (gym_id, schedule_id),
  KEY ix_session_templates_activity (gym_id, activity_id),
  CONSTRAINT fk_session_templates_schedule FOREIGN KEY (gym_id, schedule_id)
    REFERENCES schedules (gym_id, id),
  CONSTRAINT fk_session_templates_activity FOREIGN KEY (gym_id, activity_id)
    REFERENCES activities (gym_id, id),
  CONSTRAINT ck_session_templates_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT ck_session_templates_duration CHECK (duration_min > 0),
  CONSTRAINT ck_session_templates_capacity CHECK (capacity > 0),
  CONSTRAINT ck_session_templates_range CHECK (valid_to >= valid_from)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- Concrete classes. template_id NULL = one-time.
-- occurrence_date: gym-local date of the template occurrence (NULL for one-time); with template_id it makes
-- expansion idempotent. overridden: this occurrence was edited on its own, template edits no longer move it.
-- Templates are never deleted while sessions point at them through the FK: delete future sessions and set
-- template_id = NULL on past ones first (composite FK cannot SET NULL because gym_id is NOT NULL).
CREATE TABLE sessions (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id           BIGINT UNSIGNED NOT NULL,
  schedule_id      BIGINT UNSIGNED NOT NULL,
  activity_id      BIGINT UNSIGNED NOT NULL,
  template_id      BIGINT UNSIGNED NULL,
  occurrence_date  DATE         NULL,
  starts_at        DATETIME(3)  NOT NULL,
  ends_at          DATETIME(3)  NOT NULL,
  capacity         SMALLINT UNSIGNED NOT NULL,
  status           ENUM('scheduled','cancelled') NOT NULL DEFAULT 'scheduled',
  cancel_reason    VARCHAR(200) NULL,
  cancelled_at     DATETIME(3)  NULL,
  overridden       BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_gym_id (gym_id, id),
  UNIQUE KEY uq_sessions_template_occurrence (template_id, occurrence_date),
  KEY ix_sessions_gym_schedule_start (gym_id, schedule_id, starts_at),
  KEY ix_sessions_gym_activity_start (gym_id, activity_id, starts_at),
  KEY ix_sessions_gym_template (gym_id, template_id),
  CONSTRAINT fk_sessions_schedule FOREIGN KEY (gym_id, schedule_id)
    REFERENCES schedules (gym_id, id),
  CONSTRAINT fk_sessions_activity FOREIGN KEY (gym_id, activity_id)
    REFERENCES activities (gym_id, id),
  CONSTRAINT fk_sessions_template FOREIGN KEY (gym_id, template_id)
    REFERENCES session_templates (gym_id, id),
  CONSTRAINT ck_sessions_time CHECK (ends_at > starts_at),
  CONSTRAINT ck_sessions_capacity CHECK (capacity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- starts_at/ends_at are copies of the session time (overlap check across gyms by user_id).
-- active_key is 1 while booked and NULL when cancelled: UNIQUE (session_id, membership_id, active_key)
-- forbids two live bookings of one membership in one session; cancelled rows never collide.
CREATE TABLE bookings (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id         BIGINT UNSIGNED NOT NULL,
  session_id     BIGINT UNSIGNED NOT NULL,
  membership_id  BIGINT UNSIGNED NOT NULL,
  user_id        BIGINT UNSIGNED NOT NULL,
  starts_at      DATETIME(3)  NOT NULL,
  ends_at        DATETIME(3)  NOT NULL,
  status         ENUM('booked','cancelled') NOT NULL DEFAULT 'booked',
  active_key     TINYINT AS (IF(status = 'booked', 1, NULL)) STORED,
  created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  cancelled_at   DATETIME(3)  NULL,
  cancelled_by   BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bookings_active (session_id, membership_id, active_key),
  KEY ix_bookings_user_status_start (user_id, status, starts_at),
  KEY ix_bookings_gym_session_status (gym_id, session_id, status),
  KEY ix_bookings_gym_member_status_start (gym_id, membership_id, status, starts_at),
  CONSTRAINT fk_bookings_session FOREIGN KEY (gym_id, session_id)
    REFERENCES sessions (gym_id, id),
  CONSTRAINT fk_bookings_membership FOREIGN KEY (gym_id, membership_id)
    REFERENCES memberships (gym_id, id),
  CONSTRAINT fk_bookings_membership_user FOREIGN KEY (membership_id, user_id)
    REFERENCES memberships (id, user_id),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_bookings_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users (id),
  CONSTRAINT ck_bookings_time CHECK (ends_at > starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- SMS link codes; only SHA-256 of the code is stored. gym_id: gym named in the invite text.
CREATE TABLE login_tokens (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  gym_id      BIGINT UNSIGNED NULL,
  code_hash   BINARY(32)   NOT NULL,
  purpose     ENUM('invite','login') NOT NULL,
  expires_at  DATETIME(3)  NOT NULL,
  used_at     DATETIME(3)  NULL,
  revoked_at  DATETIME(3)  NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_login_tokens_code (code_hash),
  KEY ix_login_tokens_user_purpose (user_id, purpose),
  KEY ix_login_tokens_expires (expires_at),
  CONSTRAINT fk_login_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_login_tokens_gym  FOREIGN KEY (gym_id)  REFERENCES gyms (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE auth_sessions (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       BIGINT UNSIGNED NOT NULL,
  token_hash    BINARY(32)   NOT NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at    DATETIME(3)  NOT NULL,
  user_agent    VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  UNIQUE KEY uq_auth_sessions_token (token_hash),
  KEY ix_auth_sessions_user (user_id),
  KEY ix_auth_sessions_expires (expires_at),
  CONSTRAINT fk_auth_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE sms_outbox (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone_e164       VARCHAR(16)  NOT NULL,
  body             TEXT         NOT NULL,
  status           ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
  attempts         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  provider_msg_id  VARCHAR(64)  NULL,
  error            VARCHAR(500) NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  sent_at          DATETIME(3)  NULL,
  PRIMARY KEY (id),
  KEY ix_sms_outbox_status_next (status, next_attempt_at),
  KEY ix_sms_outbox_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

CREATE TABLE audit_log (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  gym_id         BIGINT UNSIGNED NULL,
  actor_user_id  BIGINT UNSIGNED NULL,
  action         VARCHAR(50)  NOT NULL,
  entity         VARCHAR(50)  NOT NULL,
  entity_id      BIGINT UNSIGNED NULL,
  data           JSON         NULL,
  at             DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_audit_log_gym_at (gym_id, at),
  CONSTRAINT fk_audit_log_gym   FOREIGN KEY (gym_id)        REFERENCES gyms (id),
  CONSTRAINT fk_audit_log_actor FOREIGN KEY (actor_user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_520_ci;

-- +goose Down

DROP TABLE audit_log;
DROP TABLE sms_outbox;
DROP TABLE auth_sessions;
DROP TABLE login_tokens;
DROP TABLE bookings;
DROP TABLE sessions;
DROP TABLE session_templates;
DROP TABLE schedule_access;
DROP TABLE schedules;
DROP TABLE activities;
DROP TABLE memberships;
DROP TABLE users;
DROP TABLE gyms;
