// Package devseed fills a development database with demo data (`dondeturno seed`).
//
// Seeds are pluggable: each area adds its own file with an init() that calls Register. Steps run in
// Order, inside one transaction, and must be idempotent (look up by natural key before inserting), so
// `seed` can run again on a seeded database. Later steps read what earlier ones created from *Env.
//
//	func init() {
//		Register(Step{Name: "activities", Order: 20, Run: func(ctx context.Context, e *Env) error { … }})
//	}
package devseed

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"sort"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Step is one seed part.
type Step struct {
	Name  string
	Order int // 10 core (gym, people); 20+ phase-2 data
	Run   func(ctx context.Context, e *Env) error
}

// Env is shared by the steps.
type Env struct {
	Tx  *sql.Tx
	Q   *store.Queries
	Now time.Time
	Log *slog.Logger

	// Filled by the core step.
	Gym         store.Gym
	Admin       store.Membership
	Teacher     store.Membership
	Students    map[string]store.Membership // by full name
	StudentList []store.Membership          // in seed order
}

var steps []Step

// Register adds a seed step. Call from init().
func Register(s Step) { steps = append(steps, s) }

// Run executes all steps in one transaction. It refuses to run in production.
func Run(ctx context.Context, db *sql.DB, env string, log *slog.Logger) error {
	if env == "production" {
		return errors.New("seed refuses to run with DT_ENV=production")
	}
	sorted := append([]Step(nil), steps...)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Order < sorted[j].Order })
	return database.InTx(ctx, db, func(tx *sql.Tx, q *store.Queries) error {
		e := &Env{Tx: tx, Q: q, Now: database.Now(), Log: log, Students: map[string]store.Membership{}}
		for _, s := range sorted {
			log.Info("seed step", "step", s.Name)
			if err := s.Run(ctx, e); err != nil {
				return errors.Join(errors.New("seed step "+s.Name), err)
			}
		}
		return nil
	})
}
