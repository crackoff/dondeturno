package sms

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Twilio sends through the Twilio Messages REST API (no SDK).
type Twilio struct {
	AccountSID string
	AuthToken  string
	// From is a sender phone number ("+1…") or a Messaging Service SID ("MG…").
	From    string
	APIBase string // default https://api.twilio.com
	Client  *http.Client
}

type twilioResponse struct {
	SID      string `json:"sid"`
	Code     int    `json:"code"`
	Message  string `json:"message"`
	MoreInfo string `json:"more_info"`
}

// Send implements Sender.
func (t *Twilio) Send(ctx context.Context, to, body string) (string, error) {
	base := t.APIBase
	if base == "" {
		base = "https://api.twilio.com"
	}
	client := t.Client
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	form := url.Values{}
	form.Set("To", to)
	form.Set("Body", body)
	if strings.HasPrefix(t.From, "MG") {
		form.Set("MessagingServiceSid", t.From)
	} else {
		form.Set("From", t.From)
	}
	endpoint := strings.TrimRight(base, "/") + "/2010-04-01/Accounts/" + url.PathEscape(t.AccountSID) + "/Messages.json"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.SetBasicAuth(t.AccountSID, t.AuthToken)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	var tr twilioResponse
	_ = json.Unmarshal(raw, &tr)
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		if tr.SID == "" {
			return "", errors.New("twilio: response without sid")
		}
		return tr.SID, nil
	}
	err = fmt.Errorf("twilio: HTTP %d code %d: %s", resp.StatusCode, tr.Code, tr.Message)
	// 4xx other than 429 (rate limit) and 401/403 (credentials, fixable by config) will fail the same way again.
	if resp.StatusCode >= 400 && resp.StatusCode < 500 &&
		resp.StatusCode != http.StatusTooManyRequests &&
		resp.StatusCode != http.StatusUnauthorized && resp.StatusCode != http.StatusForbidden {
		return "", &PermanentError{Err: err}
	}
	return "", err
}
