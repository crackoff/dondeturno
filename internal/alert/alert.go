// Package alert reports operational failures (SMS failed after retries, job failures, backup failures,
// 5xx spikes). Alerts are log lines at ERROR level with msg "ALERT", easy to find in journald:
//
//	journalctl -u dondeturno | grep '"msg":"ALERT"'
package alert

import (
	"context"
	"log/slog"
)

// Notifier delivers a short alert text to the operator.
type Notifier interface {
	Alert(ctx context.Context, text string)
}

// Log writes alerts to the log at ERROR level.
type Log struct{ Logger *slog.Logger }

// Alert implements Notifier.
func (l Log) Alert(ctx context.Context, text string) {
	l.Logger.ErrorContext(ctx, "ALERT", "text", text)
}
