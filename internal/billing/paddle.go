package billing

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

// Subscription is the part of Paddle's subscription entity the app uses (webhook data and API responses).
type Subscription struct {
	ID                   string           `json:"id"`
	Status               string           `json:"status"`
	CustomerID           string           `json:"customer_id"`
	UpdatedAt            time.Time        `json:"updated_at"`
	CanceledAt           *time.Time       `json:"canceled_at"`
	PausedAt             *time.Time       `json:"paused_at"`
	CurrentBillingPeriod *BillingPeriod   `json:"current_billing_period"`
	ScheduledChange      *ScheduledChange `json:"scheduled_change"`
	CustomData           map[string]any   `json:"custom_data"`
}

// BillingPeriod of a subscription.
type BillingPeriod struct {
	StartsAt time.Time `json:"starts_at"`
	EndsAt   time.Time `json:"ends_at"`
}

// ScheduledChange is a change Paddle applies at the end of the period ("cancel", "pause", "resume").
type ScheduledChange struct {
	Action      string    `json:"action"`
	EffectiveAt time.Time `json:"effective_at"`
}

// API calls Paddle's REST API (https://developer.paddle.com/api-reference/overview) with a server-side key.
type API struct {
	BaseURL string // https://sandbox-api.paddle.com or https://api.paddle.com
	Key     string
	HTTP    *http.Client
}

// APIError is a non-2xx answer from Paddle.
type APIError struct {
	Status int
	Code   string // Paddle's error code, e.g. "forbidden", "entity_not_found"
	Detail string
}

func (e *APIError) Error() string {
	return fmt.Sprintf("paddle: %d %s: %s", e.Status, e.Code, e.Detail)
}

// GetSubscription loads a subscription (permission subscription.read).
func (a *API) GetSubscription(ctx context.Context, id string) (Subscription, error) {
	var out struct {
		Data Subscription `json:"data"`
	}
	err := a.do(ctx, http.MethodGet, "/subscriptions/"+url.PathEscape(id), nil, &out)
	return out.Data, err
}

// CancelAtPeriodEnd schedules the cancellation for the end of the billing period (permission
// subscription.write). The subscription stays active, with scheduled_change.action "cancel", until then.
func (a *API) CancelAtPeriodEnd(ctx context.Context, id string) (Subscription, error) {
	var out struct {
		Data Subscription `json:"data"`
	}
	err := a.do(ctx, http.MethodPost, "/subscriptions/"+url.PathEscape(id)+"/cancel",
		map[string]string{"effective_from": "next_billing_period"}, &out)
	return out.Data, err
}

// PortalURL creates a customer portal session and returns its overview link (permission
// customer_portal_session.write). Links are temporary: create one per click, never store it.
func (a *API) PortalURL(ctx context.Context, customerID, subscriptionID string) (string, error) {
	body := map[string]any{}
	if subscriptionID != "" {
		body["subscription_ids"] = []string{subscriptionID}
	}
	var out struct {
		Data struct {
			URLs struct {
				General struct {
					Overview string `json:"overview"`
				} `json:"general"`
			} `json:"urls"`
		} `json:"data"`
	}
	if err := a.do(ctx, http.MethodPost, "/customers/"+url.PathEscape(customerID)+"/portal-sessions", body, &out); err != nil {
		return "", err
	}
	if out.Data.URLs.General.Overview == "" {
		return "", fmt.Errorf("paddle: portal session without an overview URL")
	}
	return out.Data.URLs.General.Overview, nil
}

func (a *API) do(ctx context.Context, method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, a.BaseURL+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+a.Key)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Paddle-Version", "1")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	hc := a.HTTP
	if hc == nil {
		hc = defaultHTTP
	}
	res, err := hc.Do(req)
	if err != nil {
		return fmt.Errorf("paddle: %w", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if err != nil {
		return fmt.Errorf("paddle: %w", err)
	}
	if res.StatusCode < 200 || res.StatusCode > 299 {
		var e struct {
			Error struct {
				Code   string `json:"code"`
				Detail string `json:"detail"`
			} `json:"error"`
		}
		_ = json.Unmarshal(raw, &e)
		return &APIError{Status: res.StatusCode, Code: e.Error.Code, Detail: e.Error.Detail}
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("paddle: decode %s %s: %w", method, path, err)
	}
	return nil
}

var defaultHTTP = &http.Client{Timeout: 15 * time.Second}
