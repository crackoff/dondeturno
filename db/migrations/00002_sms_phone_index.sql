-- Index for the per-phone daily SMS cap (internal/sms: MaxPerPhonePerDay).

-- +goose Up
ALTER TABLE sms_outbox ADD KEY ix_sms_outbox_phone_created (phone_e164, created_at);

-- +goose Down
ALTER TABLE sms_outbox DROP KEY ix_sms_outbox_phone_created;
