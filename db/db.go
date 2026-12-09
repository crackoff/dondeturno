// Package db embeds the SQL migrations and holds the sqlc config and queries.
package db

import "embed"

//go:generate go tool sqlc generate -f sqlc.yaml

// Migrations holds the goose migration files (migrations/*.sql).
//
//go:embed migrations/*.sql
var Migrations embed.FS
