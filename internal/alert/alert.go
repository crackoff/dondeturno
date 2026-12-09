// Package alert sends operational alerts (failed SMS, job failures, backup failures, 5xx spikes) to the log
// and, when DT_ALERT_TELEGRAM_TOKEN and DT_ALERT_TELEGRAM_CHAT are set, to a Telegram chat. Telegram messages
// are throttled so an alert storm sends one message plus a summary.
package alert

import (
	"context"
	"log/slog"
	"time"

	"dondeturno/internal/config"
)

// Notifier delivers a short alert text to the operator.
type Notifier interface {
	Alert(ctx context.Context, text string)
}

// Log writes alerts to the log at ERROR level.
type Log struct{ Logger *slog.Logger }

// Alert implements Notifier.
func (l Log) Alert(_ context.Context, text string) { l.Logger.Error("ALERT", "text", text) }

// Multi sends to every notifier.
type Multi []Notifier

// Alert implements Notifier.
func (m Multi) Alert(ctx context.Context, text string) {
	for _, n := range m {
		n.Alert(ctx, text)
	}
}

// Dispatcher is the app's notifier: log + throttled Telegram (if configured).
type Dispatcher struct {
	Multi
	telegram *Telegram
}

// FromConfig builds the dispatcher. Without Telegram settings alerts only go to the log.
func FromConfig(cfg config.Config, log *slog.Logger) *Dispatcher {
	d := &Dispatcher{Multi: Multi{Log{Logger: log}}}
	if cfg.AlertTelegramToken != "" && cfg.AlertTelegramChat != "" {
		d.telegram = &Telegram{Token: cfg.AlertTelegramToken, Chat: cfg.AlertTelegramChat, Logger: log}
		d.Multi = append(d.Multi, NewThrottle(d.telegram, 10*time.Minute, 20))
	}
	return d
}

// Close waits (until ctx is done) for Telegram messages still being sent.
func (d *Dispatcher) Close(ctx context.Context) {
	if d != nil && d.telegram != nil {
		d.telegram.Wait(ctx)
	}
}
