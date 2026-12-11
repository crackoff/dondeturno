package sms_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/sms"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

type fakeSender struct {
	mu   sync.Mutex
	errs []error // returned in order; nil = success
	sent []string
}

func (f *fakeSender) Send(_ context.Context, to, body string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var err error
	if len(f.errs) > 0 {
		err, f.errs = f.errs[0], f.errs[1:]
	}
	if err != nil {
		return "", err
	}
	f.sent = append(f.sent, to+"|"+body)
	return "SM123", nil
}

type countAlert struct{ n int }

func (c *countAlert) Alert(context.Context, string) { c.n++ }

func TestOutboxWorker(t *testing.T) {
	db := testdb.New(t)
	ctx := context.Background()
	q := store.New(db)
	now := time.Now().UTC().Truncate(time.Millisecond)
	clock := now
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	enqueue := func(to string) uint64 {
		id, err := q.EnqueueSMS(ctx, store.EnqueueSMSParams{PhoneE164: to, Body: "hola", NextAttemptAt: now, CreatedAt: now})
		if err != nil {
			t.Fatal(err)
		}
		return uint64(id)
	}
	get := func(id uint64) store.SmsOutbox {
		r, err := q.GetSMS(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}

	// Success.
	f := &fakeSender{}
	al := &countAlert{}
	w := &sms.Worker{DB: db, Sender: f, Logger: log, Alert: al, Now: func() time.Time { return clock }}
	ok := enqueue("+59899000101")
	if n, err := w.RunOnce(ctx); err != nil || n != 1 {
		t.Fatalf("run: n=%d err=%v", n, err)
	}
	if r := get(ok); r.Status != store.SmsOutboxStatusSent || r.ProviderMsgID.String != "SM123" || r.Attempts != 1 || !r.SentAt.Valid {
		t.Fatalf("sent row %+v", r)
	}

	// Transient errors: retried with backoff, failed after MaxAttempts, alert once.
	tmp := errors.New("timeout")
	f.errs = []error{tmp, tmp, tmp, tmp, tmp}
	id := enqueue("+59899000102")
	for attempt := 1; attempt <= sms.MaxAttempts; attempt++ {
		if n, err := w.RunOnce(ctx); err != nil || n != 1 {
			t.Fatalf("attempt %d: n=%d err=%v", attempt, n, err)
		}
		r := get(id)
		if int(r.Attempts) != attempt {
			t.Fatalf("attempts %d, want %d", r.Attempts, attempt)
		}
		if attempt < sms.MaxAttempts {
			if r.Status != store.SmsOutboxStatusPending || !r.NextAttemptAt.Equal(clock.Add(sms.Backoff(attempt))) {
				t.Fatalf("attempt %d row %+v", attempt, r)
			}
			// Not due yet.
			if n, _ := w.RunOnce(ctx); n != 0 {
				t.Fatalf("picked before backoff ended")
			}
			clock = clock.Add(sms.Backoff(attempt))
		} else if r.Status != store.SmsOutboxStatusFailed || r.Error.String != "timeout" {
			t.Fatalf("final row %+v", r)
		}
	}
	if al.n != 1 {
		t.Fatalf("alerts %d", al.n)
	}

	// Permanent error: failed at once.
	f.errs = []error{&sms.PermanentError{Err: errors.New("invalid number")}}
	id = enqueue("+59899000103")
	if _, err := w.RunOnce(ctx); err != nil {
		t.Fatal(err)
	}
	if r := get(id); r.Status != store.SmsOutboxStatusFailed || r.Attempts != 1 {
		t.Fatalf("permanent row %+v", r)
	}
}

func TestDailyLimit(t *testing.T) {
	db := testdb.New(t)
	ctx := context.Background()
	q := store.New(db)
	now := time.Now().UTC().Truncate(time.Millisecond)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	const phone, other = "+59899000201", "+59899000202"

	// Enqueue: the 11th message in 24 hours is refused; other phones are not affected.
	for i := range sms.MaxPerPhonePerDay {
		if err := sms.Enqueue(ctx, q, phone, "hola", now.Add(time.Duration(i)*time.Minute)); err != nil {
			t.Fatalf("enqueue %d: %v", i+1, err)
		}
	}
	if err := sms.Enqueue(ctx, q, phone, "hola", now.Add(time.Hour)); !errors.Is(err, sms.ErrDailyLimit) {
		t.Fatalf("11th enqueue: %v", err)
	}
	if err := sms.Enqueue(ctx, q, other, "hola", now.Add(time.Hour)); err != nil {
		t.Fatalf("other phone: %v", err)
	}
	// 24 hours after the first message, one slot is free again.
	if err := sms.Enqueue(ctx, q, phone, "hola", now.Add(24*time.Hour)); err != nil {
		t.Fatalf("after window: %v", err)
	}

	// Worker: rows that slipped past Enqueue are not sent once 10 went out in 24 hours.
	for range 2 {
		if _, err := q.EnqueueSMS(ctx, store.EnqueueSMSParams{PhoneE164: phone, Body: "extra", NextAttemptAt: now, CreatedAt: now}); err != nil {
			t.Fatal(err)
		}
	}
	f := &fakeSender{}
	clock := now.Add(time.Hour)
	w := &sms.Worker{DB: db, Sender: f, Logger: log, Batch: 50, Now: func() time.Time { return clock }}
	if _, err := w.RunOnce(ctx); err != nil {
		t.Fatal(err)
	}
	toPhone := 0
	for _, s := range f.sent {
		if s[:len(phone)] == phone {
			toPhone++
		}
	}
	if toPhone != sms.MaxPerPhonePerDay {
		t.Fatalf("sent to phone %d, want %d", toPhone, sms.MaxPerPhonePerDay)
	}
	rows, err := q.ListSMSForPhone(ctx, phone)
	if err != nil {
		t.Fatal(err)
	}
	failed := 0
	for _, r := range rows {
		if r.Status == store.SmsOutboxStatusFailed {
			failed++
		}
	}
	if failed != 2 { // the two extras; the row queued 24 hours later is not due yet
		t.Fatalf("failed %d of %d", failed, len(rows))
	}
}

func TestTwilio(t *testing.T) {
	var got url.Values
	var user, pass string
	status := 201
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/2010-04-01/Accounts/AC1/Messages.json" || r.Method != "POST" {
			t.Errorf("path %s %s", r.Method, r.URL.Path)
		}
		user, pass, _ = r.BasicAuth()
		_ = r.ParseForm()
		got = r.PostForm
		w.WriteHeader(status)
		if status == 201 {
			io.WriteString(w, `{"sid":"SMabc"}`)
		} else {
			io.WriteString(w, `{"code":21211,"message":"Invalid 'To' Phone Number"}`)
		}
	}))
	defer srv.Close()

	tw := &sms.Twilio{AccountSID: "AC1", AuthToken: "tok", From: "+15005550006", APIBase: srv.URL}
	id, err := tw.Send(context.Background(), "+59899123456", "hola")
	if err != nil || id != "SMabc" || user != "AC1" || pass != "tok" {
		t.Fatalf("id=%q err=%v auth=%s:%s", id, err, user, pass)
	}
	if got.Get("To") != "+59899123456" || got.Get("Body") != "hola" || got.Get("From") != "+15005550006" || got.Has("MessagingServiceSid") {
		t.Fatalf("form %v", got)
	}

	tw.From = "MG0123456789abcdef"
	if _, err := tw.Send(context.Background(), "+59899123456", "hola"); err != nil {
		t.Fatal(err)
	}
	if got.Get("MessagingServiceSid") != "MG0123456789abcdef" || got.Has("From") {
		t.Fatalf("form with messaging service %v", got)
	}

	status = 400
	if _, err := tw.Send(context.Background(), "+1", "x"); !sms.IsPermanent(err) {
		t.Fatalf("400 should be permanent: %v", err)
	}
	status = 503
	if _, err := tw.Send(context.Background(), "+1", "x"); err == nil || sms.IsPermanent(err) {
		t.Fatalf("503 should be retryable: %v", err)
	}
	status = 429
	if _, err := tw.Send(context.Background(), "+1", "x"); err == nil || sms.IsPermanent(err) {
		t.Fatalf("429 should be retryable: %v", err)
	}
}

func TestTexts(t *testing.T) {
	if got := sms.InviteText("Náutico Ribera", "https://dondeturno.app/l/K7Q2X9PM"); got != "Náutico Ribera te dio de alta en DondeTurno. Entrá para reservar tus clases: https://dondeturno.app/l/K7Q2X9PM" {
		t.Fatal(got)
	}
	if got := sms.LoginText("en", "L"); got != "Your DondeTurno sign-in link: L It expires in 15 minutes." {
		t.Fatal(got)
	}
	if got := sms.LoginText("es", "L"); got != "Tu link para entrar a DondeTurno: L Vence en 15 minutos." {
		t.Fatal(got)
	}
}

func TestInviteGymDailyCap(t *testing.T) {
	db := testdb.New(t)
	ctx := context.Background()
	q := store.New(db)
	now := time.Now().UTC().Truncate(time.Millisecond)
	g := testdb.Gym(t, db, "cap-a", "Cap A")
	other := testdb.Gym(t, db, "cap-b", "Cap B")
	phone := func(i int) string { return fmt.Sprintf("+59899%06d", 500000+i) }
	for i := range sms.MaxInvitesPerGymPerDay {
		if err := sms.EnqueueInvite(ctx, q, g.ID, phone(i), "invite", now); err != nil {
			t.Fatalf("invite %d: %v", i, err)
		}
	}
	if err := sms.EnqueueInvite(ctx, q, g.ID, phone(999), "invite", now.Add(time.Minute)); !errors.Is(err, sms.ErrGymInviteLimit) {
		t.Fatalf("over the cap: %v", err)
	}
	if err := sms.EnqueueInvite(ctx, q, other.ID, phone(999), "invite", now.Add(time.Minute)); err != nil {
		t.Fatalf("other gym: %v", err)
	}
	// Sign-in links (no gym) do not count.
	if err := sms.Enqueue(ctx, q, phone(998), "login", now.Add(time.Minute)); err != nil {
		t.Fatalf("login link: %v", err)
	}
	if err := sms.EnqueueInvite(ctx, q, g.ID, phone(999), "invite", now.Add(24*time.Hour+time.Second)); err != nil {
		t.Fatalf("after window: %v", err)
	}
}

// Concurrent invites of one school near the cap: the gym row lock lets exactly the remaining ones through and
// refuses the rest at enqueue time (the caller sees ErrGymInviteLimit, nothing is queued past the cap).
func TestInviteGymCapConcurrent(t *testing.T) {
	db := testdb.New(t)
	ctx := context.Background()
	q := store.New(db)
	now := time.Now().UTC().Truncate(time.Millisecond)
	g := testdb.Gym(t, db, "cap-race", "Cap Race")
	left := 2
	for i := range sms.MaxInvitesPerGymPerDay - left {
		if err := sms.EnqueueInvite(ctx, q, g.ID, fmt.Sprintf("+59899%06d", 600000+i), "invite", now); err != nil {
			t.Fatalf("invite %d: %v", i, err)
		}
	}
	const n = 8
	errs := make([]error, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs[i] = database.InTx(ctx, db, func(_ *sql.Tx, tq *store.Queries) error {
				if err := sms.EnqueueInvite(ctx, tq, g.ID, fmt.Sprintf("+59899%06d", 700000+i), "invite", now); err != nil {
					return err
				}
				time.Sleep(20 * time.Millisecond) // keep the transaction open: without the lock the others would pass the count
				return nil
			})
		}()
	}
	wg.Wait()
	ok, refused := 0, 0
	for _, err := range errs {
		switch {
		case err == nil:
			ok++
		case errors.Is(err, sms.ErrGymInviteLimit):
			refused++
		default:
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if ok != left || refused != n-left {
		t.Fatalf("accepted %d, refused %d; want %d and %d", ok, refused, left, n-left)
	}
	queued, err := q.CountRecentInvitesForGym(ctx, store.CountRecentInvitesForGymParams{
		GymID: sql.NullInt64{Int64: int64(g.ID), Valid: true}, Since: now.Add(-time.Hour),
	})
	if err != nil || queued != int64(sms.MaxInvitesPerGymPerDay) {
		t.Fatalf("queued %d (err %v)", queued, err)
	}
}
