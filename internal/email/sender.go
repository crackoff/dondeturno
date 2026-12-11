// Package email sends email through a provider (Resend), always via the email_outbox table, like internal/sms.
package email

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"
)

// Message is one email.
type Message struct {
	To      string
	Subject string
	Text    string
	HTML    string
	// IdempotencyKey makes a retried send not deliver twice (the worker sets "email-<outbox id>").
	IdempotencyKey string
	// ExpiresAt (optional) is when the message stops being useful, e.g. the sign-in link's expiry: the outbox
	// worker does not send or retry it after that.
	ExpiresAt time.Time
}

// Sender delivers one email. It returns the provider's message id.
type Sender interface {
	Send(ctx context.Context, m Message) (providerID string, err error)
}

// PermanentError marks a failure that retrying will not fix (e.g. an invalid address).
type PermanentError struct{ Err error }

func (e *PermanentError) Error() string { return "permanent: " + e.Err.Error() }
func (e *PermanentError) Unwrap() error { return e.Err }

// IsPermanent reports whether err is a PermanentError.
func IsPermanent(err error) bool {
	var p *PermanentError
	return errors.As(err, &p)
}

// Off refuses every message without logging it: production without DT_RESEND_API_KEY, where the email-link
// request is refused anyway and a sign-in link must never reach the log.
type Off struct{}

// Send implements Sender.
func (Off) Send(context.Context, Message) (string, error) {
	return "", &PermanentError{Err: errors.New("email sending is off (DT_RESEND_API_KEY unset)")}
}

// Console logs messages instead of sending them (development, DT_RESEND_API_KEY unset). The log has the text
// body, which carries the sign-in link.
type Console struct {
	Logger *slog.Logger
	mu     sync.Mutex
	n      int
}

// Send implements Sender.
func (c *Console) Send(_ context.Context, m Message) (string, error) {
	c.mu.Lock()
	c.n++
	n := c.n
	c.mu.Unlock()
	c.Logger.Info("email (console)", "to", m.To, "subject", m.Subject, "body", m.Text)
	return fmt.Sprintf("console-%d", n), nil
}
