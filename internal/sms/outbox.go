package sms

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/apperr"
	"dondeturno/internal/store"
)

// MaxAttempts is how many times one message is tried before it is marked failed.
const MaxAttempts = 5

// lease hides a claimed row from other workers while it is being sent.
const lease = 2 * time.Minute

// MaxPerPhonePerDay caps the messages one phone gets in any rolling 24 hours.
const MaxPerPhonePerDay = 10

const day = 24 * time.Hour

// MaxInvitesPerGymPerDay caps the invite SMS one school queues in any rolling 24 hours (abuse guard for
// self-registered schools; on top of MaxPerPhonePerDay).
const MaxInvitesPerGymPerDay = 100

// ErrDailyLimit is returned by Enqueue when the phone already reached MaxPerPhonePerDay.
var ErrDailyLimit = apperr.New(http.StatusTooManyRequests, "rate_limited", "too many SMS to this phone today, try again tomorrow")

// ErrGymInviteLimit is returned by EnqueueInvite when the gym already reached MaxInvitesPerGymPerDay.
var ErrGymInviteLimit = apperr.New(http.StatusTooManyRequests, "invite_limit", "this gym sent too many invites today, try again tomorrow")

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

// Enqueue stores a message in the outbox. Call it inside the transaction that creates the token,
// so the SMS goes out only if the change commits. Returns ErrDailyLimit past MaxPerPhonePerDay.
func Enqueue(ctx context.Context, q *store.Queries, toE164, body string, now time.Time) error {
	return enqueue(ctx, q, 0, toE164, body, now)
}

// EnqueueInvite is Enqueue for an invite a gym sends: it also counts toward the gym's daily cap and returns
// ErrGymInviteLimit past MaxInvitesPerGymPerDay.
func EnqueueInvite(ctx context.Context, q *store.Queries, gymID uint64, toE164, body string, now time.Time) error {
	n, err := q.CountRecentInvitesForGym(ctx, store.CountRecentInvitesForGymParams{
		GymID: sql.NullInt64{Int64: int64(gymID), Valid: true}, Since: now.Add(-day),
	})
	if err != nil {
		return err
	}
	if n >= MaxInvitesPerGymPerDay {
		return ErrGymInviteLimit
	}
	return enqueue(ctx, q, gymID, toE164, body, now)
}

func enqueue(ctx context.Context, q *store.Queries, gymID uint64, toE164, body string, now time.Time) error {
	n, err := q.CountRecentSMSForPhone(ctx, store.CountRecentSMSForPhoneParams{PhoneE164: toE164, Since: now.Add(-day)})
	if err != nil {
		return err
	}
	if n >= MaxPerPhonePerDay {
		return ErrDailyLimit
	}
	_, err = q.EnqueueSMS(ctx, store.EnqueueSMSParams{
		GymID: sql.NullInt64{Int64: int64(gymID), Valid: gymID != 0}, PhoneE164: toE164, Body: body, NextAttemptAt: now, CreatedAt: now,
	})
	return err
}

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
	rows, err := q.ClaimDueSMS(ctx, store.ClaimDueSMSParams{NextAttemptAt: now, Limit: int32(batch)})
	if err != nil {
		_ = tx.Rollback()
		return 0, err
	}
	for _, r := range rows {
		if err := q.LeaseSMS(ctx, store.LeaseSMSParams{NextAttemptAt: now.Add(lease), ID: r.ID}); err != nil {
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
		// Hard cap: Enqueue already refuses, this catches concurrent enqueues.
		sent, err := qs.CountSentSMSForPhone(ctx, store.CountSentSMSForPhoneParams{
			PhoneE164: r.PhoneE164, Since: sql.NullTime{Time: w.now().Add(-day), Valid: true},
		})
		if err != nil {
			return len(rows), err
		}
		if sent >= MaxPerPhonePerDay {
			if err := qs.MarkSMSFailed(ctx, store.MarkSMSFailedParams{Error: nullStr("daily limit per phone reached"), ID: r.ID}); err != nil {
				return len(rows), err
			}
			w.Logger.Warn("sms dropped: daily limit", "outbox_id", r.ID, "phone", maskPhone(r.PhoneE164))
			continue
		}
		// Same for the school's invite cap: EnqueueInvite counts without a lock, concurrent invites can pass it.
		if r.GymID.Valid {
			gymSent, err := qs.CountSentInvitesForGym(ctx, store.CountSentInvitesForGymParams{
				GymID: r.GymID, Since: sql.NullTime{Time: w.now().Add(-day), Valid: true},
			})
			if err != nil {
				return len(rows), err
			}
			if gymSent >= MaxInvitesPerGymPerDay {
				if err := qs.MarkSMSFailed(ctx, store.MarkSMSFailedParams{Error: nullStr("daily invite limit per school reached"), ID: r.ID}); err != nil {
					return len(rows), err
				}
				w.Logger.Warn("sms dropped: school invite limit", "outbox_id", r.ID, "gym_id", r.GymID.Int64)
				continue
			}
		}
		sendCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
		id, sendErr := w.Sender.Send(sendCtx, r.PhoneE164, r.Body)
		cancel()
		done := w.now()
		switch {
		case sendErr == nil:
			err = qs.MarkSMSSent(ctx, store.MarkSMSSentParams{
				SentAt: sql.NullTime{Time: done, Valid: true}, ProviderMsgID: sql.NullString{String: id, Valid: id != ""}, ID: r.ID,
			})
			w.Logger.Info("sms sent", "outbox_id", r.ID, "attempt", attempts, "provider_id", id)
		case IsPermanent(sendErr) || attempts >= MaxAttempts:
			err = qs.MarkSMSFailed(ctx, store.MarkSMSFailedParams{Error: nullStr(sendErr.Error()), ID: r.ID})
			w.Logger.Error("sms failed", "outbox_id", r.ID, "attempt", attempts, "err", sendErr)
			if w.Alert != nil {
				w.Alert.Alert(ctx, fmt.Sprintf("SMS %d to %s failed after %d attempts: %v", r.ID, maskPhone(r.PhoneE164), attempts, sendErr))
			}
		default:
			err = qs.MarkSMSRetry(ctx, store.MarkSMSRetryParams{
				NextAttemptAt: done.Add(Backoff(attempts)), Error: nullStr(sendErr.Error()), ID: r.ID,
			})
			w.Logger.Warn("sms retry", "outbox_id", r.ID, "attempt", attempts, "err", sendErr)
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

func maskPhone(p string) string {
	if len(p) <= 6 {
		return p
	}
	return p[:len(p)-4] + "····"
}
