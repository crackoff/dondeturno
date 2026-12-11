package email

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/apperr"
	"dondeturno/internal/store"
)

// MaxAttempts is how many times one message is tried before it is marked failed.
const MaxAttempts = 5

// lease hides a claimed row from other workers while it is being sent.
const lease = 2 * time.Minute

// MaxPerAddressPerDay caps the messages one address gets in any rolling 24 hours.
const MaxPerAddressPerDay = 10

const day = 24 * time.Hour

// ErrDailyLimit is returned by Enqueue when the address already reached MaxPerAddressPerDay.
var ErrDailyLimit = apperr.New(http.StatusTooManyRequests, "rate_limited", "too many emails to this address today, try again tomorrow")

// Backoff before attempt n+1 after n failed attempts.
func Backoff(attempts int) time.Duration {
	switch attempts {
	case 1:
		return 30 * time.Second
	case 2:
		return 2 * time.Minute
	case 3:
		return 10 * time.Minute
	default:
		return 30 * time.Minute
	}
}

// Enqueue stores a message in the outbox. Call it inside the transaction that creates the token, so the email
// goes out only if the change commits. Returns ErrDailyLimit past MaxPerAddressPerDay.
func Enqueue(ctx context.Context, q *store.Queries, m Message, now time.Time) error {
	n, err := q.CountRecentEmailForAddress(ctx, store.CountRecentEmailForAddressParams{ToEmail: m.To, Since: now.Add(-day)})
	if err != nil {
		return err
	}
	if n >= MaxPerAddressPerDay {
		return ErrDailyLimit
	}
	_, err = q.EnqueueEmail(ctx, store.EnqueueEmailParams{
		ToEmail: m.To, Subject: m.Subject, TextBody: m.Text, HtmlBody: m.HTML, NextAttemptAt: now,
		ExpiresAt: sql.NullTime{Time: m.ExpiresAt, Valid: !m.ExpiresAt.IsZero()}, CreatedAt: now,
	})
	return err
}

// errExpired is recorded for messages that expired before they could be sent (a sign-in link nobody can use).
const errExpired = "expired before it could be sent"

// Worker sends due outbox messages.
type Worker struct {
	DB     *sql.DB
	Sender Sender
	Logger *slog.Logger
	Alert  alert.Notifier
	Batch  int
	Now    func() time.Time
}

func (w *Worker) now() time.Time {
	if w.Now != nil {
		return w.Now().UTC().Truncate(time.Millisecond)
	}
	return time.Now().UTC().Truncate(time.Millisecond)
}

// RunOnce claims due messages (FOR UPDATE SKIP LOCKED), sends them and records the result.
// It returns how many messages were attempted.
func (w *Worker) RunOnce(ctx context.Context) (int, error) {
	batch := w.Batch
	if batch <= 0 {
		batch = 20
	}
	now := w.now()
	tx, err := w.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	q := store.New(tx)
	rows, err := q.ClaimDueEmail(ctx, store.ClaimDueEmailParams{NextAttemptAt: now, Limit: int32(batch)})
	if err != nil {
		_ = tx.Rollback()
		return 0, err
	}
	for _, r := range rows {
		if err := q.LeaseEmail(ctx, store.LeaseEmailParams{NextAttemptAt: now.Add(lease), ID: r.ID}); err != nil {
			_ = tx.Rollback()
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}

	qs := store.New(w.DB)
	for _, r := range rows {
		attempts := int(r.Attempts) + 1
		// Checked right before each send: earlier messages of the batch may have taken a while.
		if r.ExpiresAt.Valid && !w.now().Before(r.ExpiresAt.Time) {
			if err := qs.MarkEmailFailed(ctx, store.MarkEmailFailedParams{Error: nullStr(errExpired), ID: r.ID}); err != nil {
				return len(rows), err
			}
			w.Logger.Warn("email expired before sending", "outbox_id", r.ID, "attempt", attempts)
			continue
		}
		sendCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
		id, sendErr := w.Sender.Send(sendCtx, Message{
			To: r.ToEmail, Subject: r.Subject, Text: r.TextBody, HTML: r.HtmlBody, IdempotencyKey: fmt.Sprintf("email-%d", r.ID),
		})
		cancel()
		done := w.now()
		switch {
		case sendErr == nil:
			err = qs.MarkEmailSent(ctx, store.MarkEmailSentParams{
				SentAt: sql.NullTime{Time: done, Valid: true}, ProviderMsgID: sql.NullString{String: id, Valid: id != ""}, ID: r.ID,
			})
			w.Logger.Info("email sent", "outbox_id", r.ID, "attempt", attempts, "provider_id", id)
		case r.ExpiresAt.Valid && !done.Add(Backoff(attempts)).Before(r.ExpiresAt.Time):
			// The next try would come after the link expired: stop here, the person asks for a new link.
			err = qs.MarkEmailFailed(ctx, store.MarkEmailFailedParams{Error: nullStr(errExpired + ": " + sendErr.Error()), ID: r.ID})
			w.Logger.Warn("email given up: expires before the next try", "outbox_id", r.ID, "attempt", attempts, "err", sendErr)
		case IsPermanent(sendErr) || attempts >= MaxAttempts:
			err = qs.MarkEmailFailed(ctx, store.MarkEmailFailedParams{Error: nullStr(sendErr.Error()), ID: r.ID})
			w.Logger.Error("email failed", "outbox_id", r.ID, "attempt", attempts, "err", sendErr)
			if w.Alert != nil {
				w.Alert.Alert(ctx, fmt.Sprintf("Email %d to %s failed after %d attempts: %v", r.ID, MaskAddress(r.ToEmail), attempts, sendErr))
			}
		default:
			err = qs.MarkEmailRetry(ctx, store.MarkEmailRetryParams{
				NextAttemptAt: done.Add(Backoff(attempts)), Error: nullStr(sendErr.Error()), ID: r.ID,
			})
			w.Logger.Warn("email retry", "outbox_id", r.ID, "attempt", attempts, "err", sendErr)
		}
		if err != nil {
			return len(rows), err
		}
	}
	return len(rows), nil
}

func nullStr(s string) sql.NullString {
	if len(s) > 500 {
		s = s[:500]
	}
	return sql.NullString{String: s, Valid: true}
}

// MaskAddress hides most of the local part for logs and alerts ("va····@yogamalvin.uy").
func MaskAddress(a string) string {
	i := strings.LastIndexByte(a, '@')
	if i <= 0 {
		return "····"
	}
	keep := 2
	if i < keep {
		keep = i
	}
	return a[:keep] + "····" + a[i:]
}
