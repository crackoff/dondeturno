package jobs

import (
	"context"
	"database/sql"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Retention of the cleanup job.
const (
	CleanupDoneTokensAfter  = 24 * time.Hour      // used or revoked link tokens
	CleanupSentSMSAfter     = 30 * 24 * time.Hour // sent SMS rows
	CleanupFailedSMSAfter   = 90 * 24 * time.Hour // failed SMS rows
	CleanupSentEmailAfter   = 30 * 24 * time.Hour // sent email rows
	CleanupFailedEmailAfter = 90 * 24 * time.Hour // failed email rows
	CleanupUnusedUsersAfter = 7 * 24 * time.Hour  // users made by an email-link request that was never opened
)

// Cleanup: daily, deletes expired/used/revoked login tokens, expired auth sessions, old SMS and email rows, and
// users an email-link request created whose link was never opened.
func init() {
	Register(func(d Deps) Job {
		return Job{
			Name:  "cleanup",
			Every: 24 * time.Hour,
			Run: func(ctx context.Context) error {
				st, err := Cleanup(ctx, d.DB, database.Now())
				if err == nil && st.Total() > 0 {
					d.Logger.Info("cleanup", "login_tokens", st.LoginTokens, "auth_sessions", st.AuthSessions, "sms", st.SMS,
						"email", st.Email, "unused_users", st.UnusedUsers)
				}
				return err
			},
		}
	})
}

// CleanupStats counts deleted rows.
type CleanupStats struct{ LoginTokens, AuthSessions, SMS, Email, UnusedUsers int64 }

// Total of all deleted rows.
func (s CleanupStats) Total() int64 {
	return s.LoginTokens + s.AuthSessions + s.SMS + s.Email + s.UnusedUsers
}

// Cleanup deletes stale rows in batches of 1000 (short locks) until none are left.
func Cleanup(ctx context.Context, db *sql.DB, now time.Time) (CleanupStats, error) {
	q := store.New(db)
	var st CleanupStats
	batches := []struct {
		n   *int64
		del func() (int64, error)
	}{
		{&st.LoginTokens, func() (int64, error) {
			return q.OpsDeleteStaleLoginTokens(ctx, store.OpsDeleteStaleLoginTokensParams{
				Now: now, DoneBefore: sql.NullTime{Time: now.Add(-CleanupDoneTokensAfter), Valid: true},
			})
		}},
		{&st.AuthSessions, func() (int64, error) { return q.DeleteExpiredAuthSessions(ctx, now) }},
		{&st.SMS, func() (int64, error) {
			return q.OpsDeleteOldSMS(ctx, store.OpsDeleteOldSMSParams{
				SentBefore: sql.NullTime{Time: now.Add(-CleanupSentSMSAfter), Valid: true}, FailedBefore: now.Add(-CleanupFailedSMSAfter),
			})
		}},
		{&st.Email, func() (int64, error) {
			return q.OpsDeleteOldEmail(ctx, store.OpsDeleteOldEmailParams{
				SentBefore: sql.NullTime{Time: now.Add(-CleanupSentEmailAfter), Valid: true}, FailedBefore: now.Add(-CleanupFailedEmailAfter),
			})
		}},
		// After the login tokens: an unused user's expired token is gone by now (and cascades anyway).
		{&st.UnusedUsers, func() (int64, error) { return q.OpsDeleteUnusedEmailUsers(ctx, now.Add(-CleanupUnusedUsersAfter)) }},
	}
	for _, b := range batches {
		for {
			n, err := b.del()
			if err != nil {
				return st, err
			}
			*b.n += n
			if n < 1000 || ctx.Err() != nil {
				break
			}
		}
	}
	return st, ctx.Err()
}
