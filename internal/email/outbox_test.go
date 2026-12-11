package email_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"dondeturno/internal/email"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

type flakySender struct {
	err    error
	sent   int
	onSend func() // runs on every send, e.g. to move the test clock
}

func (f *flakySender) Send(context.Context, email.Message) (string, error) {
	if f.onSend != nil {
		f.onSend()
	}
	if f.err != nil {
		return "", f.err
	}
	f.sent++
	return "re_1", nil
}

// A sign-in link is useless after it expires: the worker neither sends it late nor retries past the expiry.
func TestOutboxStopsAtExpiry(t *testing.T) {
	db := testdb.New(t)
	ctx := context.Background()
	q := store.New(db)
	now := time.Now().UTC().Truncate(time.Millisecond)
	clock := now
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	f := &flakySender{err: errors.New("timeout")}
	w := &email.Worker{DB: db, Sender: f, Logger: log, Now: func() time.Time { return clock }}

	enqueue := func(to string, expires time.Time) store.EmailOutbox {
		t.Helper()
		m := email.Message{To: to, Subject: "Tu link", Text: "x", HTML: "<p>x</p>", ExpiresAt: expires}
		if err := email.Enqueue(ctx, q, m, now); err != nil {
			t.Fatal(err)
		}
		rows, err := q.ListEmailForAddress(ctx, to)
		if err != nil || len(rows) != 1 {
			t.Fatalf("rows %v (err %v)", rows, err)
		}
		return rows[0]
	}
	get := func(id uint64) store.EmailOutbox {
		t.Helper()
		r, err := q.GetEmail(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}

	// 15-minute link: retries at +30 s, +2 m, +10 m, then gives up instead of waiting 30 m.
	link := enqueue("expira@escuela-test.uy", now.Add(15*time.Minute))
	for i := 0; i < 3; i++ {
		if _, err := w.RunOnce(ctx); err != nil {
			t.Fatal(err)
		}
		r := get(link.ID)
		if r.Status != store.EmailOutboxStatusPending {
			t.Fatalf("attempt %d: %+v", i+1, r)
		}
		clock = r.NextAttemptAt
	}
	if _, err := w.RunOnce(ctx); err != nil {
		t.Fatal(err)
	}
	if r := get(link.ID); r.Status != store.EmailOutboxStatusFailed || !strings.HasPrefix(r.Error.String, "expired") || r.Attempts != 4 {
		t.Fatalf("after the last useful try %+v", r)
	}

	// Already expired when the worker picks it up (worker down): never sent.
	f.err = nil
	clock = now
	late := enqueue("tarde@escuela-test.uy", now.Add(time.Minute))
	clock = now.Add(2 * time.Minute)
	if _, err := w.RunOnce(ctx); err != nil {
		t.Fatal(err)
	}
	if r := get(late.ID); r.Status != store.EmailOutboxStatusFailed || f.sent != 0 {
		t.Fatalf("expired row %+v, sent %d", r, f.sent)
	}

	// No expiry: sent as before.
	plain := enqueue("normal@escuela-test.uy", time.Time{})
	if _, err := w.RunOnce(ctx); err != nil {
		t.Fatal(err)
	}
	if r := get(plain.ID); r.Status != store.EmailOutboxStatusSent || f.sent != 1 {
		t.Fatalf("plain row %+v", r)
	}

	// Expires while an earlier message of the same batch is sending: checked again right before its own send.
	clock = now.Add(time.Hour)
	now = clock
	first := enqueue("primero@escuela-test.uy", time.Time{})
	second := enqueue("segundo@escuela-test.uy", now.Add(time.Minute))
	f.onSend = func() { clock = clock.Add(2 * time.Minute) }
	if _, err := w.RunOnce(ctx); err != nil {
		t.Fatal(err)
	}
	if r := get(first.ID); r.Status != store.EmailOutboxStatusSent {
		t.Fatalf("first row %+v", r)
	}
	if r := get(second.ID); r.Status != store.EmailOutboxStatusFailed || !strings.HasPrefix(r.Error.String, "expired") || f.sent != 2 {
		t.Fatalf("second row %+v, sent %d", r, f.sent)
	}
}
