package jobs

import (
	"context"
	"time"

	"dondeturno/internal/email"
)

// Email outbox sender: every 3 seconds, drains due messages.
func init() {
	Register(func(d Deps) Job {
		w := &email.Worker{DB: d.DB, Sender: d.Email, Logger: d.Logger, Alert: d.Alert}
		return Job{
			Name:  "email_outbox",
			Every: 3 * time.Second,
			Run: func(ctx context.Context) error {
				if d.Email == nil {
					return nil
				}
				for {
					n, err := w.RunOnce(ctx)
					if err != nil || n == 0 {
						return err
					}
				}
			},
		}
	})
}
