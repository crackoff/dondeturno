// Package sms sends text messages through a provider, always via the sms_outbox table.
package sms

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
)

// Sender delivers one SMS. It returns the provider's message id.
type Sender interface {
	Send(ctx context.Context, toE164, body string) (providerID string, err error)
}

// PermanentError marks a failure that retrying will not fix (e.g. invalid number).
type PermanentError struct{ Err error }

func (e *PermanentError) Error() string { return "permanent: " + e.Err.Error() }
func (e *PermanentError) Unwrap() error { return e.Err }

// IsPermanent reports whether err is a PermanentError.
func IsPermanent(err error) bool {
	var p *PermanentError
	return errors.As(err, &p)
}

// Console logs messages instead of sending them (development). The log has the full link.
type Console struct {
	Logger *slog.Logger
	n      int
}

// Send implements Sender.
func (c *Console) Send(_ context.Context, to, body string) (string, error) {
	c.n++
	c.Logger.Info("SMS (console)", "to", to, "body", body)
	return fmt.Sprintf("console-%d", c.n), nil
}
