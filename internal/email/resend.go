package email

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Resend sends through the Resend HTTP API (POST /emails, no SDK).
type Resend struct {
	APIKey  string
	From    string // "DondeTurno <no-responder@dondeturno.app>"
	APIBase string // default https://api.resend.com
	Client  *http.Client
}

type resendRequest struct {
	From    string   `json:"from"`
	To      []string `json:"to"`
	Subject string   `json:"subject"`
	HTML    string   `json:"html"`
	Text    string   `json:"text"`
}

type resendResponse struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Message string `json:"message"`
}

// Send implements Sender.
func (r *Resend) Send(ctx context.Context, m Message) (string, error) {
	base := r.APIBase
	if base == "" {
		base = "https://api.resend.com"
	}
	client := r.Client
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	payload, err := json.Marshal(resendRequest{From: r.From, To: []string{m.To}, Subject: m.Subject, HTML: m.HTML, Text: m.Text})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/emails", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+r.APIKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "dondeturno")
	if m.IdempotencyKey != "" {
		req.Header.Set("Idempotency-Key", m.IdempotencyKey)
	}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	var rr resendResponse
	_ = json.Unmarshal(raw, &rr)
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		if rr.ID == "" {
			return "", errors.New("resend: response without id")
		}
		return rr.ID, nil
	}
	err = fmt.Errorf("resend: HTTP %d %s: %s", resp.StatusCode, rr.Name, rr.Message)
	// 400/422 (bad address or payload) fail the same way again. 401/403 (key, unverified domain) are fixed in the
	// settings, 409 (concurrent idempotent request) and 429 pass: those are retried.
	if resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnprocessableEntity {
		return "", &PermanentError{Err: err}
	}
	return "", err
}
