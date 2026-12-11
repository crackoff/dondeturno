// Package billing runs the paid school logo (docs/ARCHITECTURE.md §17): Paddle Billing subscriptions kept up
// to date by webhooks, the Paddle API calls behind "Administrar pago" and "Cancelar renovación", and the rule
// that decides whether a gym's logo is shown.
package billing

import (
	"database/sql"
	"time"

	"dondeturno/internal/store"
)

// Paddle subscription statuses (https://developer.paddle.com/api-reference/subscriptions/overview).
const (
	StatusActive   = "active"
	StatusTrialing = "trialing"
	StatusPastDue  = "past_due"
	StatusPaused   = "paused"
	StatusCanceled = "canceled"
)

// Paid reports whether a subscription pays for the logo at now: active, trialing or past_due (Paddle's
// dunning grace), or canceled while its last period has not ended.
func Paid(s store.GymSubscription, now time.Time) bool {
	switch s.Status {
	case StatusActive, StatusTrialing, StatusPastDue:
		return true
	case StatusCanceled:
		return s.CurrentPeriodEnd.Valid && s.CurrentPeriodEnd.Time.After(now)
	}
	return false
}

// LogoState is what the school screen and the platform list show about a gym's logo subscription.
type LogoState struct {
	// Paid: the logo is shown (when an image is uploaded).
	Paid bool
	// Subscribed: the gym has had at least one subscription (lapsed = Subscribed && !Paid).
	Subscribed bool
	// The subscription that decides: the paid one that runs longest, else the latest one.
	Status         string
	SubscriptionID string
	CustomerID     string
	// PaidUntil is the end of the current period while paid (null when Paddle has none, e.g. paused).
	PaidUntil sql.NullTime
	// CancelAtPeriodEnd: nothing renews any more; the logo stays until PaidUntil.
	CancelAtPeriodEnd bool
	// Renewing lists the subscriptions that Paddle will charge again (two checkouts can overlap).
	Renewing []string
	// LapsedAt is when the last subscription stopped paying (only when not paid).
	LapsedAt sql.NullTime
}

// Lapsed reports whether the gym paid before and does not now (the Lapsed boards).
func (l LogoState) Lapsed() bool { return l.Subscribed && !l.Paid }

// Renews reports whether Paddle will charge the subscription again.
func Renews(s store.GymSubscription) bool {
	switch s.Status {
	case StatusActive, StatusTrialing, StatusPastDue:
		return !s.CancelAtPeriodEnd
	}
	return false
}

// StateOf picks the deciding subscription of one gym's subscriptions.
func StateOf(subs []store.GymSubscription, now time.Time) LogoState {
	var best *store.GymSubscription
	var renewing []string
	paid := false
	for i := range subs {
		s := &subs[i]
		if Renews(*s) {
			renewing = append(renewing, s.PaddleSubscriptionID)
		}
		p := Paid(*s, now)
		switch {
		case best == nil:
			best, paid = s, p
		case p && !paid:
			best, paid = s, true
		case p == paid && later(*s, *best, p):
			best = s
		}
	}
	if best == nil {
		return LogoState{}
	}
	st := LogoState{
		Paid:           paid,
		Subscribed:     true,
		Status:         best.Status,
		SubscriptionID: best.PaddleSubscriptionID,
		CustomerID:     best.PaddleCustomerID,
		Renewing:       renewing,
	}
	if paid {
		st.PaidUntil = best.CurrentPeriodEnd
		st.CancelAtPeriodEnd = len(renewing) == 0
		return st
	}
	switch {
	case best.EndedAt.Valid:
		st.LapsedAt = best.EndedAt
	case best.CurrentPeriodEnd.Valid:
		st.LapsedAt = best.CurrentPeriodEnd
	default:
		st.LapsedAt = sql.NullTime{Time: best.PaddleUpdatedAt, Valid: true}
	}
	return st
}

// later reports whether a should decide over b: among paid subscriptions the one that runs longest, among
// unpaid ones the most recently updated.
func later(a, b store.GymSubscription, paid bool) bool {
	if paid {
		ae, be := periodEnd(a), periodEnd(b)
		if !ae.Equal(be) {
			return ae.After(be)
		}
	}
	return a.PaddleUpdatedAt.After(b.PaddleUpdatedAt)
}

// periodEnd treats an unknown end of a paid subscription as far away.
func periodEnd(s store.GymSubscription) time.Time {
	if s.CurrentPeriodEnd.Valid {
		return s.CurrentPeriodEnd.Time
	}
	return time.Date(9999, 1, 1, 0, 0, 0, 0, time.UTC)
}

// StatesByGym groups subscriptions by gym and returns each gym's state (gyms without subscriptions are absent).
func StatesByGym(subs []store.GymSubscription, now time.Time) map[uint64]LogoState {
	by := map[uint64][]store.GymSubscription{}
	for _, s := range subs {
		by[s.GymID] = append(by[s.GymID], s)
	}
	out := make(map[uint64]LogoState, len(by))
	for id, list := range by {
		out[id] = StateOf(list, now)
	}
	return out
}
