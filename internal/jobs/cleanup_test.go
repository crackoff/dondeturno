package jobs

import (
	"context"
	"testing"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/testdb"
)

func TestCleanup(t *testing.T) {
	db := testdb.New(t)
	now := database.Now()
	u := testdb.User(t, db, "+59899888001")
	ins := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	h := func(b byte) []byte { x := make([]byte, 32); x[0] = b; return x }
	day := 24 * time.Hour
	// login_tokens: expired, used 2 days ago, revoked 2 days ago, used 1 h ago (kept), live (kept).
	ins(`INSERT INTO login_tokens (user_id, code_hash, purpose, expires_at) VALUES (?, ?, 'login', ?)`, u.ID, h(1), now.Add(-time.Minute))
	ins(`INSERT INTO login_tokens (user_id, code_hash, purpose, expires_at, used_at) VALUES (?, ?, 'invite', ?, ?)`, u.ID, h(2), now.Add(5*day), now.Add(-2*day))
	ins(`INSERT INTO login_tokens (user_id, code_hash, purpose, expires_at, revoked_at) VALUES (?, ?, 'invite', ?, ?)`, u.ID, h(3), now.Add(5*day), now.Add(-2*day))
	ins(`INSERT INTO login_tokens (user_id, code_hash, purpose, expires_at, used_at) VALUES (?, ?, 'invite', ?, ?)`, u.ID, h(4), now.Add(5*day), now.Add(-time.Hour))
	ins(`INSERT INTO login_tokens (user_id, code_hash, purpose, expires_at) VALUES (?, ?, 'invite', ?)`, u.ID, h(5), now.Add(5*day))
	// auth_sessions: expired, live.
	ins(`INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)`, u.ID, h(6), now.Add(-time.Second))
	ins(`INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)`, u.ID, h(7), now.Add(day))
	// sms_outbox: old sent, recent sent, old failed, recent failed, pending.
	ins(`INSERT INTO sms_outbox (phone_e164, body, status, sent_at) VALUES ('+59899888001', 'a', 'sent', ?)`, now.Add(-31*day))
	ins(`INSERT INTO sms_outbox (phone_e164, body, status, sent_at) VALUES ('+59899888001', 'b', 'sent', ?)`, now.Add(-day))
	ins(`INSERT INTO sms_outbox (phone_e164, body, status, created_at) VALUES ('+59899888001', 'c', 'failed', ?)`, now.Add(-91*day))
	ins(`INSERT INTO sms_outbox (phone_e164, body, status, created_at) VALUES ('+59899888001', 'd', 'failed', ?)`, now.Add(-day))
	ins(`INSERT INTO sms_outbox (phone_e164, body, created_at) VALUES ('+59899888001', 'e', ?)`, now.Add(-100*day))

	st, err := Cleanup(context.Background(), db, now)
	if err != nil {
		t.Fatal(err)
	}
	if st != (CleanupStats{LoginTokens: 3, AuthSessions: 1, SMS: 2}) {
		t.Fatalf("stats %+v", st)
	}
	var tokens, sessions, sms int
	db.QueryRow(`SELECT COUNT(*) FROM login_tokens`).Scan(&tokens)
	db.QueryRow(`SELECT COUNT(*) FROM auth_sessions`).Scan(&sessions)
	db.QueryRow(`SELECT COUNT(*) FROM sms_outbox`).Scan(&sms)
	if tokens != 2 || sessions != 1 || sms != 3 {
		t.Fatalf("left tokens %d sessions %d sms %d", tokens, sessions, sms)
	}
	if st, _ := Cleanup(context.Background(), db, now); st.Total() != 0 {
		t.Fatalf("second run %+v", st)
	}
}
