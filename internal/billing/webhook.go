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
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Webhook limits.
const (
	// SignatureTolerance is how far the Paddle-Signature timestamp may be from our clock. Each delivery and
	// retry is signed anew; replays inside the window are dropped by the event id.
	SignatureTolerance = 5 * time.Minute
	maxWebhookBody     = 1 << 20
	// apiTimeout keeps the webhook answer inside Paddle's 5 s limit when it loads a subscription.
	apiTimeout = 4 * time.Second
)

var (
	errSignature = errors.New("paddle webhook: bad signature")
	errStale     = errors.New("paddle webhook: stale timestamp")
)

// VerifySignature checks a Paddle-Signature header ("ts=1671552777;h1=<hex>", h1 repeated while the secret
// is rotated): HMAC-SHA256 of "<ts>:<raw body>" with the destination's secret key, compared in constant time.
func VerifySignature(header string, body []byte, secret string, now time.Time) error {
	if secret == "" {
		return errSignature
	}
	var ts string
	var sigs []string
	for _, part := range strings.Split(header, ";") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		switch k {
		case "ts":
			ts = v
		case "h1":
			sigs = append(sigs, v)
		}
	}
	sec, err := strconv.ParseInt(ts, 10, 64)
	if err != nil || len(sigs) == 0 {
		return errSignature
	}
	if d := now.Sub(time.Unix(sec, 0)); d > SignatureTolerance || d < -SignatureTolerance {
		return errStale
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(ts + ":"))
	mac.Write(body)
	want := mac.Sum(nil)
	for _, s := range sigs {
		got, err := hex.DecodeString(s)
		if err == nil && hmac.Equal(got, want) {
			return nil
		}
	}
	return errSignature
}

// Event is a Paddle notification (https://developer.paddle.com/webhooks/overview).
type Event struct {
	EventID    string          `json:"event_id"`
	EventType  string          `json:"event_type"`
	OccurredAt time.Time       `json:"occurred_at"`
	Data       json.RawMessage `json:"data"`
}

// ServeHTTP handles POST /webhooks/paddle: verify the signature, process the event once, answer 200. Any
// other answer makes Paddle retry, so failures that a retry can fix answer 500.
func (s *Service) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if s.Config.PaddleWebhookSecret == "" {
		s.log().Error("paddle webhook received but DT_PADDLE_WEBHOOK_SECRET is not set")
		http.Error(w, "webhook not configured", http.StatusServiceUnavailable)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBody))
	if err != nil {
		http.Error(w, "body too large", http.StatusRequestEntityTooLarge)
		return
	}
	if err := VerifySignature(r.Header.Get("Paddle-Signature"), body, s.Config.PaddleWebhookSecret, time.Now()); err != nil {
		s.log().Warn("paddle webhook rejected", "err", err)
		http.Error(w, "invalid signature", http.StatusUnauthorized)
		return
	}
	var ev Event
	if err := json.Unmarshal(body, &ev); err != nil || ev.EventID == "" || ev.EventType == "" {
		s.log().Warn("paddle webhook: malformed event", "err", err)
		http.Error(w, "malformed event", http.StatusBadRequest)
		return
	}
	if err := s.HandleEvent(r.Context(), ev); err != nil {
		s.log().Error("paddle webhook failed", "event_id", ev.EventID, "event_type", ev.EventType, "err", err)
		http.Error(w, "processing failed", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = w.Write([]byte("ok\n"))
}

// HandleEvent processes one verified event, once per event id. Subscription events carry the subscription;
// transaction.completed and adjustment.* (refunds, chargebacks) carry a subscription id, whose current state
// is loaded from the API. Other event types are recorded and ignored.
func (s *Service) HandleEvent(ctx context.Context, ev Event) error {
	q := store.New(s.DB)
	seen, err := q.PaddleEventSeen(ctx, ev.EventID)
	if err != nil {
		return err
	}
	if seen > 0 {
		return nil
	}
	sub, err := s.subscriptionOf(ctx, ev)
	if err != nil {
		return err
	}
	occurred := ev.OccurredAt.UTC().Truncate(time.Millisecond)
	if occurred.IsZero() {
		occurred = s.now()
	}
	return database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		n, err := q.InsertPaddleEvent(ctx, store.InsertPaddleEventParams{EventID: ev.EventID, EventType: ev.EventType, OccurredAt: occurred})
		if err != nil {
			return err
		}
		if n == 0 || sub == nil {
			return nil // processed by a concurrent delivery, or nothing to update
		}
		if sub.UpdatedAt.IsZero() {
			sub.UpdatedAt = occurred
		}
		return s.apply(ctx, q, *sub, ev)
	})
}

// subscriptionOf returns the subscription an event is about, or nil.
func (s *Service) subscriptionOf(ctx context.Context, ev Event) (*Subscription, error) {
	switch {
	case strings.HasPrefix(ev.EventType, "subscription."):
		var sub Subscription
		if err := json.Unmarshal(ev.Data, &sub); err != nil {
			return nil, err
		}
		if sub.ID == "" || sub.Status == "" {
			return nil, errors.New("subscription event without id or status")
		}
		return &sub, nil
	case ev.EventType == "transaction.completed", strings.HasPrefix(ev.EventType, "adjustment."):
		var ref struct {
			SubscriptionID string `json:"subscription_id"`
		}
		if err := json.Unmarshal(ev.Data, &ref); err != nil {
			return nil, err
		}
		if ref.SubscriptionID == "" {
			return nil, nil // one-off transaction: not a logo subscription
		}
		if s.API == nil {
			// Not acknowledged, so Paddle retries and the event is applied once the key is set.
			return nil, fmt.Errorf("paddle webhook: DT_PADDLE_API_KEY not set, cannot refresh subscription %s for %s",
				ref.SubscriptionID, ev.EventType)
		}
		actx, cancel := context.WithTimeout(ctx, apiTimeout)
		defer cancel()
		sub, err := s.API.GetSubscription(actx, ref.SubscriptionID)
		if err != nil {
			return nil, err
		}
		return &sub, nil
	}
	return nil, nil
}

// apply saves a subscription for its gym: the gym already stored for it, else the one in the signed
// customData of the checkout. Subscriptions that do not belong to a gym are logged and skipped.
func (s *Service) apply(ctx context.Context, q *store.Queries, sub Subscription, ev Event) error {
	var gymID uint64
	prev, err := q.GetGymSubscriptionByPaddleID(ctx, sub.ID)
	switch {
	case err == nil:
		gymID = prev.GymID
	case errors.Is(err, sql.ErrNoRows):
		id, cerr := s.gymFromCustomData(sub.CustomData)
		if cerr != nil {
			s.log().Warn("paddle webhook: subscription without a known gym", "event_id", ev.EventID, "subscription", sub.ID, "err", cerr)
			return nil
		}
		if _, gerr := q.GetGymByID(ctx, id); errors.Is(gerr, sql.ErrNoRows) {
			s.log().Warn("paddle webhook: subscription for a gym that does not exist", "event_id", ev.EventID, "subscription", sub.ID, "gym_id", id)
			return nil
		} else if gerr != nil {
			return gerr
		}
		gymID = id
	default:
		return err
	}
	s.log().Info("paddle subscription", "event_type", ev.EventType, "gym_id", gymID, "subscription", sub.ID, "status", sub.Status)
	return s.save(ctx, q, gymID, sub, ev.EventType)
}
