package jobs

import (
	"context"
	"database/sql"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
)

// Session expansion: extends every template's rolling 8-week window once a day, from 03:00 gym time.
// It wakes every 15 minutes; templates whose window has not moved are skipped without a write.
func init() {
	Register(func(d Deps) Job {
		return Job{
			Name:  "session_expansion",
			Every: 15 * time.Minute,
			Run: func(ctx context.Context) error {
				n, err := schedule.ExpandDue(ctx, d.DB, func(ctx context.Context, fn func(q *store.Queries) error) error {
					return database.InTx(ctx, d.DB, func(_ *sql.Tx, q *store.Queries) error { return fn(q) })
				}, database.Now())
				if n > 0 {
					d.Logger.Info("sessions expanded", "created", n)
				}
				return err
			},
		}
	})
}
