-- name: GetGymByID :one
SELECT * FROM gyms WHERE id = ?;

-- name: GetGymBySlug :one
SELECT * FROM gyms WHERE slug = ?;

-- name: CreateGym :execlastid
INSERT INTO gyms (slug, name, country, timezone, color) VALUES (?, ?, ?, ?, ?);

-- name: SetGymStatus :exec
UPDATE gyms SET status = ? WHERE id = ?;
