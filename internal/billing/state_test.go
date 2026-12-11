package billing_test

import (
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"testing"
	"time"

	"dondeturno/internal/billing"
	"dondeturno/internal/store"
)

var now = time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)

func sub(id, status string, periodEnd, updated time.Time) store.GymSubscription {
	s := store.GymSubscription{GymID: 1, PaddleSubscriptionID: id, PaddleCustomerID: "ctm_1", Status: status, PaddleUpdatedAt: updated}
	if !periodEnd.IsZero() {
		s.CurrentPeriodEnd = sql.NullTime{Time: periodEnd, Valid: true}
	}
	return s
}

func TestPaid(t *testing.T) {
	future, past := now.Add(24*time.Hour), now.Add(-24*time.Hour)
	for _, c := range []struct {
		s    store.GymSubscription
		want bool
	}{
		{sub("a", "active", future, now), true},
		{sub("a", "trialing", future, now), true},
		{sub("a", "past_due", past, now), true}, // dunning grace
		{sub("a", "canceled", future, now), true},
		{sub("a", "canceled", past, now), false},
		{sub("a", "canceled", time.Time{}, now), false},
		{sub("a", "paused", future, now), false},
		{sub("a", "something_new", future, now), false},
	} {
		if got := billing.Paid(c.s, now); got != c.want {
			t.Errorf("%s period %v: got %v", c.s.Status, c.s.CurrentPeriodEnd, got)
		}
	}
}

func TestStateOf(t *testing.T) {
	if st := billing.StateOf(nil, now); st.Paid || st.Subscribed || st.Lapsed() {
		t.Fatalf("no subscriptions: %+v", st)
	}
	end := now.AddDate(1, 0, 0)

	// A paid subscription wins over a newer canceled one.
	old := sub("old", "canceled", time.Time{}, now.Add(time.Hour))
	old.EndedAt = sql.NullTime{Time: now.Add(-time.Hour), Valid: true}
	st := billing.StateOf([]store.GymSubscription{old, sub("new", "active", end, now)}, now)
	if !st.Paid || st.SubscriptionID != "new" || !st.PaidUntil.Time.Equal(end) || st.Lapsed() {
		t.Fatalf("paid: %+v", st)
	}

	// Canceled at period end: paid until then, shown as canceling.
	c := sub("c", "active", end, now)
	c.CancelAtPeriodEnd = true
	if st := billing.StateOf([]store.GymSubscription{c}, now); !st.Paid || !st.CancelAtPeriodEnd {
		t.Fatalf("canceling: %+v", st)
	}
	if st := billing.StateOf([]store.GymSubscription{sub("c", "canceled", end, now)}, now); !st.Paid || !st.CancelAtPeriodEnd {
		t.Fatalf("canceled, period not over: %+v", st)
	}

	// Two overlapping checkouts: one canceling, one still renewing. The longest period decides what is shown,
	// but the renewal is not reported as canceled while another subscription renews.
	long := sub("long", "active", end.AddDate(0, 1, 0), now)
	long.CancelAtPeriodEnd = true
	st = billing.StateOf([]store.GymSubscription{long, sub("short", "active", end, now)}, now)
	if st.SubscriptionID != "long" || st.CancelAtPeriodEnd || len(st.Renewing) != 1 || st.Renewing[0] != "short" {
		t.Fatalf("overlapping: %+v", st)
	}

	// Lapsed: the latest subscription decides; lapsed_at from ended_at, else the period end.
	st = billing.StateOf([]store.GymSubscription{old}, now)
	if st.Paid || !st.Lapsed() || !st.LapsedAt.Time.Equal(old.EndedAt.Time) {
		t.Fatalf("lapsed: %+v", st)
	}
	st = billing.StateOf([]store.GymSubscription{sub("x", "canceled", now.Add(-48*time.Hour), now)}, now)
	if !st.Lapsed() || !st.LapsedAt.Time.Equal(now.Add(-48*time.Hour)) {
		t.Fatalf("lapsed by period end: %+v", st)
	}

	by := billing.StatesByGym([]store.GymSubscription{sub("a", "active", end, now), {GymID: 2, PaddleSubscriptionID: "b", Status: "paused", PaddleUpdatedAt: now}}, now)
	if !by[1].Paid || by[2].Paid || !by[2].Lapsed() || by[3].Subscribed {
		t.Fatalf("by gym: %+v", by)
	}
}

func signature(secret string, ts int64, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	fmt.Fprintf(mac, "%d:", ts)
	mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

func TestVerifySignature(t *testing.T) {
	body := []byte(`{"event_id":"evt_1"}`)
	ts := now.Unix()
	good := signature("secret", ts, body)
	ok := func(header string, at time.Time) error { return billing.VerifySignature(header, body, "secret", at) }
	if err := ok(fmt.Sprintf("ts=%d;h1=%s", ts, good), now); err != nil {
		t.Fatalf("valid: %v", err)
	}
	// Secret rotation: several h1, one matches.
	if err := ok(fmt.Sprintf("ts=%d;h1=%s;h1=%s", ts, signature("old", ts, body), good), now); err != nil {
		t.Fatalf("rotation: %v", err)
	}
	for name, c := range map[string]struct {
		header string
		at     time.Time
	}{
		"wrong secret": {fmt.Sprintf("ts=%d;h1=%s", ts, signature("other", ts, body)), now},
		"stale":        {fmt.Sprintf("ts=%d;h1=%s", ts, good), now.Add(billing.SignatureTolerance + time.Second)},
		"future":       {fmt.Sprintf("ts=%d;h1=%s", ts, good), now.Add(-billing.SignatureTolerance - time.Second)},
		"other ts":     {fmt.Sprintf("ts=%d;h1=%s", ts+1, good), now},
		"no signature": {fmt.Sprintf("ts=%d", ts), now},
		"no timestamp": {"h1=" + good, now},
		"empty":        {"", now},
		"not hex":      {fmt.Sprintf("ts=%d;h1=zz", ts), now},
	} {
		if err := ok(c.header, c.at); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if err := billing.VerifySignature(fmt.Sprintf("ts=%d;h1=%s", ts, good), body, "", now); err == nil {
		t.Error("empty secret accepted")
	}
	if err := billing.VerifySignature(fmt.Sprintf("ts=%d;h1=%s", ts, good), append(body, ' '), "secret", now); err == nil {
		t.Error("changed body accepted")
	}
}
