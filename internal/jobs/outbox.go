package jobs

import (
	"context"
	"time"

	"dondeturno/internal/sms"
)

// SMS outbox sender: every 3 seconds, drains due messages.
func init() {
	Register(func(d Deps) Job {
		w := &sms.Worker{DB: d.DB, Sender: d.SMS, Logger: d.Logger, Alert: d.Alert}
		return Job{
			Name:  "sms_outbox",
			Every: 3 * time.Second,
			Run: func(ctx context.Context) error {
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
