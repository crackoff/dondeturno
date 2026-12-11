package billing

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/config"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Errors (codes listed in api/openapi.yaml).
var (
	ErrNotConfigured  = apperr.New(http.StatusServiceUnavailable, "billing_not_configured", "Paddle is not configured on this server")
	ErrNoSubscription = apperr.Conflict("subscription_not_found", "the gym has no logo subscription")
	ErrNotRenewing    = apperr.Conflict("subscription_not_renewing", "the subscription is not active or is already canceled")
	ErrPaddleFailed   = apperr.New(http.StatusBadGateway, "paddle_unavailable", "Paddle did not answer; try again")
	errBadCustomData  = errors.New("custom data without a valid gym signature")
)

// Keys of the checkout customData and the context of its signature.
const (
	customDataGym      = "gym_id"
	customDataUser     = "user_id"
	customDataSig      = "dt_sig"
	checkoutSigContext = "dondeturno-logo-checkout:v1:"
)

// Service runs the logo subscription rules.
type Service struct {
	DB     *sql.DB
	Config config.Config
	API    *API // nil without DT_PADDLE_API_KEY
	Logger *slog.Logger
	Now    func() time.Time // nil → database.Now
}

// New builds the service from the configuration.
func New(db *sql.DB, cfg config.Config, log *slog.Logger) *Service {
	s := &Service{DB: db, Config: cfg, Logger: log}
	if cfg.PaddleAPIKey != "" {
		s.API = &API{BaseURL: cfg.PaddleAPIBase, Key: cfg.PaddleAPIKey}
	}
	return s
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC().Truncate(time.Millisecond)
	}
	return database.Now()
}

func (s *Service) log() *slog.Logger {
	if s.Logger != nil {
		return s.Logger
	}
	return slog.Default()
}

// State returns a gym's logo subscription state.
func (s *Service) State(ctx context.Context, gymID uint64) (LogoState, error) {
	subs, err := store.New(s.DB).ListGymSubscriptions(ctx, gymID)
	if err != nil {
		return LogoState{}, err
	}
	return StateOf(subs, s.now()), nil
}

// CheckoutData is the customData passed to Paddle.Checkout.open: the gym and the paying user, signed so a
// webhook can trust which gym a subscription belongs to (the browser could send any gym id otherwise).
func (s *Service) CheckoutData(gymID, userID uint64) map[string]string {
	g, u := strconv.FormatUint(gymID, 10), strconv.FormatUint(userID, 10)
	return map[string]string{customDataGym: g, customDataUser: u, customDataSig: s.sign(g, u)}
}

func (s *Service) sign(gym, user string) string {
	mac := hmac.New(sha256.New, []byte(checkoutSigContext+s.Config.PaddleWebhookSecret))
	mac.Write([]byte(gym + ":" + user))
	return hex.EncodeToString(mac.Sum(nil))
}

// gymFromCustomData returns the gym of a checkout's signed customData.
func (s *Service) gymFromCustomData(cd map[string]any) (uint64, error) {
	str := func(k string) string {
		switch v := cd[k].(type) {
		case string:
			return v
		case float64:
			return strconv.FormatFloat(v, 'f', -1, 64)
		}
		return ""
	}
	g, u, sig := str(customDataGym), str(customDataUser), str(customDataSig)
	if g == "" || u == "" || sig == "" || s.Config.PaddleWebhookSecret == "" {
		return 0, errBadCustomData
	}
	want, err := hex.DecodeString(sig)
	if err != nil {
		return 0, errBadCustomData
	}
	got, _ := hex.DecodeString(s.sign(g, u))
	if !hmac.Equal(want, got) {
		return 0, errBadCustomData
	}
	id, err := strconv.ParseUint(g, 10, 64)
	if err != nil || id == 0 {
		return 0, errBadCustomData
	}
	return id, nil
}

// Cancel schedules the end of the gym's logo subscription for the end of the paid period ("Cancelar
// renovación"). The logo stays until then. Paddle's answer is saved right away, so the screen shows the
// "visible hasta" state without waiting for the webhook.
func (s *Service) Cancel(ctx context.Context, gymID, actorID uint64) (LogoState, error) {
	if s.API == nil {
		return LogoState{}, ErrNotConfigured
	}
	st, err := s.State(ctx, gymID)
	if err != nil {
		return LogoState{}, err
	}
	if !st.Subscribed {
		return LogoState{}, ErrNoSubscription
	}
	if !st.Paid || len(st.Renewing) == 0 {
		return LogoState{}, ErrNotRenewing
	}
	// Every renewal stops (two overlapping checkouts make two subscriptions).
	for _, id := range st.Renewing {
		sub, err := s.API.CancelAtPeriodEnd(ctx, id)
		var apiErr *APIError
		switch {
		case errors.As(err, &apiErr) && apiErr.Code == "subscription_locked_pending_changes":
			// Already scheduled (an earlier cancel was accepted but its state was not saved): take Paddle's
			// current state and go on with the other renewals.
			if sub, err = s.API.GetSubscription(ctx, id); err != nil {
				s.log().Error("paddle get subscription failed", "gym_id", gymID, "subscription", id, "err", err)
				return LogoState{}, ErrPaddleFailed
			}
		case err != nil:
			s.log().Error("paddle cancel failed", "gym_id", gymID, "subscription", id, "err", err)
			return LogoState{}, ErrPaddleFailed
		default:
			// Who asked is recorded as soon as Paddle has accepted, even if saving the new state fails below
			// (the webhook brings the state later).
			if err := audit(ctx, store.New(s.DB), gymID, actorID, "logo.cancel", map[string]any{"subscription_id": id}); err != nil {
				s.log().Error("audit logo.cancel failed", "gym_id", gymID, "subscription", id, "err", err)
			}
		}
		err = database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
			return s.save(ctx, q, gymID, sub, "api.cancel")
		})
		if err != nil {
			return LogoState{}, err
		}
	}
	return s.State(ctx, gymID)
}

// PortalURL returns a fresh Paddle customer portal link for the gym's subscription ("Administrar pago").
func (s *Service) PortalURL(ctx context.Context, gymID uint64) (string, error) {
	if s.API == nil {
		return "", ErrNotConfigured
	}
	st, err := s.State(ctx, gymID)
	if err != nil {
		return "", err
	}
	if !st.Subscribed || st.CustomerID == "" {
		return "", ErrNoSubscription
	}
	u, err := s.API.PortalURL(ctx, st.CustomerID, st.SubscriptionID)
	if err != nil {
		s.log().Error("paddle portal session failed", "gym_id", gymID, "customer", st.CustomerID, "err", err)
		return "", ErrPaddleFailed
	}
	return u, nil
}

// save upserts a subscription from Paddle data for a known gym and audits status changes.
func (s *Service) save(ctx context.Context, q *store.Queries, gymID uint64, sub Subscription, source string) error {
	prev, err := q.GetGymSubscriptionByPaddleID(ctx, sub.ID)
	hadPrev := err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	p := paramsFrom(gymID, sub)
	if err := q.UpsertGymSubscription(ctx, p); err != nil {
		return err
	}
	if hadPrev && (p.PaddleUpdatedAt.Before(prev.PaddleUpdatedAt) || (prev.Status == p.Status && prev.CancelAtPeriodEnd == p.CancelAtPeriodEnd)) {
		return nil // older payload, or nothing the owner would want in the log
	}
	return audit(ctx, q, gymID, 0, "logo.subscription", map[string]any{
		"subscription_id": sub.ID, "status": p.Status, "cancel_at_period_end": p.CancelAtPeriodEnd, "source": source,
	})
}

// paramsFrom maps Paddle's subscription to the stored row.
func paramsFrom(gymID uint64, sub Subscription) store.UpsertGymSubscriptionParams {
	p := store.UpsertGymSubscriptionParams{
		GymID:                gymID,
		PaddleSubscriptionID: sub.ID,
		PaddleCustomerID:     sub.CustomerID,
		Status:               sub.Status,
		CancelAtPeriodEnd:    sub.ScheduledChange != nil && sub.ScheduledChange.Action == "cancel",
		PaddleUpdatedAt:      sub.UpdatedAt.UTC().Truncate(time.Microsecond),
	}
	if b := sub.CurrentBillingPeriod; b != nil && !b.EndsAt.IsZero() {
		p.CurrentPeriodEnd = sql.NullTime{Time: b.EndsAt.UTC().Truncate(time.Millisecond), Valid: true}
	}
	switch {
	case sub.Status == StatusCanceled && sub.CanceledAt != nil:
		p.EndedAt = sql.NullTime{Time: sub.CanceledAt.UTC().Truncate(time.Millisecond), Valid: true}
	case sub.Status == StatusPaused && sub.PausedAt != nil:
		p.EndedAt = sql.NullTime{Time: sub.PausedAt.UTC().Truncate(time.Millisecond), Valid: true}
	}
	return p
}

func audit(ctx context.Context, q *store.Queries, gymID, actorID uint64, action string, data map[string]any) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return fmt.Errorf("audit data: %w", err)
	}
	id := sql.NullInt64{Int64: int64(gymID), Valid: true}
	return q.InsertAudit(ctx, store.InsertAuditParams{
		GymID: id, ActorUserID: sql.NullInt64{Int64: int64(actorID), Valid: actorID != 0},
		Action: action, Entity: "gym", EntityID: id, Data: raw,
	})
}
