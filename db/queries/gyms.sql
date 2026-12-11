-- name: GetGymByID :one
SELECT * FROM gyms WHERE id = ?;

-- name: GetGymBySlug :one
SELECT * FROM gyms WHERE slug = ?;

-- name: CreateGym :execlastid
INSERT INTO gyms (slug, name, country, timezone, color) VALUES (?, ?, ?, ?, ?);

-- name: CreateSelfGym :execlastid
-- A school registered by its own admin (origin 'self').
INSERT INTO gyms (slug, name, country, timezone, color, origin, created_by) VALUES (?, ?, ?, ?, ?, 'self', ?);

-- name: GymSlugExists :one
SELECT EXISTS (SELECT 1 FROM gyms WHERE slug = ?) AS taken;

-- name: GymSlugsTaken :many
-- Which of the candidate slugs are used (registration suggestions).
SELECT slug FROM gyms WHERE slug IN (sqlc.slice(slugs));

-- name: CountGymsCreatedBy :one
-- Schools a user registered (at most 3 per user).
SELECT COUNT(*) FROM gyms WHERE created_by = ? AND origin = 'self';

-- name: SetGymStatus :exec
UPDATE gyms SET status = ? WHERE id = ?;
