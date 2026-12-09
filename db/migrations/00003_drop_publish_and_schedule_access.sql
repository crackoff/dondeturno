-- Every schedule is visible as soon as it has classes, and every student of a gym sees all its schedules:
-- no draft/published state and no per-student schedule access.

-- +goose Up
ALTER TABLE schedules DROP COLUMN status, DROP COLUMN published_at;
DROP TABLE schedule_access;

-- +goose Down
ALTER TABLE schedules
  ADD COLUMN status       ENUM('draft','published') NOT NULL DEFAULT 'draft' AFTER valid_to,
  ADD COLUMN published_at DATETIME(3) NULL AFTER status;
UPDATE schedules SET status = 'published', published_at = created_at;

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

INSERT INTO schedule_access (gym_id, schedule_id, membership_id)
SELECT s.gym_id, s.id, m.id FROM schedules s JOIN memberships m ON m.gym_id = s.gym_id AND m.role = 'student';
