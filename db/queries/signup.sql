-- School self-registration (internal/signup).

-- name: InsertLegalAcceptance :execlastid
INSERT INTO legal_acceptances (user_id, gym_id, terms_version, privacy_version, accepted_at) VALUES (?, ?, ?, ?, ?);

-- name: ListLegalAcceptancesForUser :many
SELECT * FROM legal_acceptances WHERE user_id = ? ORDER BY id;
