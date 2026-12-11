package auth

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Turnstile checks Cloudflare Turnstile tokens (registration form and email-link request). A nil *Turnstile, or
// one without a secret, accepts everything: the check is off in development.
type Turnstile struct {
	Secret    string
	VerifyURL string // default https://challenges.cloudflare.com/turnstile/v0/siteverify
	Client    *http.Client
}

type turnstileResponse struct {
	Success    bool     `json:"success"`
	ErrorCodes []string `json:"error-codes"`
}

// Verify returns ErrCaptchaFailed for a missing, invalid, expired or reused token, another error when Cloudflare
// cannot be reached.
func (t *Turnstile) Verify(ctx context.Context, token, ip string) error {
	if t == nil || t.Secret == "" {
		return nil
	}
	if token == "" || len(token) > 4096 {
		return ErrCaptchaFailed
	}
	endpoint := t.VerifyURL
	if endpoint == "" {
		endpoint = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
	}
	client := t.Client
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	form := url.Values{"secret": {t.Secret}, "response": {token}}
	if ip != "" {
		form.Set("remoteip", ip)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("turnstile: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 16<<10))
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("turnstile: HTTP %d", resp.StatusCode)
	}
	var tr turnstileResponse
	if err := json.Unmarshal(raw, &tr); err != nil {
		return fmt.Errorf("turnstile: %w", err)
	}
	if !tr.Success {
		return ErrCaptchaFailed
	}
	return nil
}
