-- name: InsertAudit :exec
INSERT INTO audit_log (gym_id, actor_user_id, action, entity, entity_id, data) VALUES (?, ?, ?, ?, ?, ?);
