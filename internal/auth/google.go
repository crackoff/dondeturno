package auth

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Google is the Google sign-in (OpenID Connect authorization code flow with PKCE, plain net/http).
type Google struct {
	ClientID      string
	ClientSecret  string
	AuthEndpoint  string // default https://accounts.google.com/o/oauth2/v2/auth
	TokenEndpoint string // default https://oauth2.googleapis.com/token
	Client        *http.Client
	Now           func() time.Time // nil → time.Now
}

var _ OAuthProvider = (*Google)(nil)

// Name implements OAuthProvider.
func (g *Google) Name() string { return "google" }

// AuthURL implements OAuthProvider.
func (g *Google) AuthURL(redirectURL, state, nonce, challenge string) string {
	endpoint := g.AuthEndpoint
	if endpoint == "" {
		endpoint = "https://accounts.google.com/o/oauth2/v2/auth"
	}
	v := url.Values{
		"client_id":             {g.ClientID},
		"redirect_uri":          {redirectURL},
		"response_type":         {"code"},
		"scope":                 {"openid email profile"},
		"state":                 {state},
		"nonce":                 {nonce},
		"code_challenge":        {challenge},
		"code_challenge_method": {"S256"},
		"prompt":                {"select_account"},
	}
	return endpoint + "?" + v.Encode()
}

type googleToken struct {
	IDToken          string `json:"id_token"`
	Error            string `json:"error"`
	ErrorDescription string `json:"error_description"`
}

// googleClaims are the ID token claims we use. aud may be a string or an array; email_verified a bool or "true".
type googleClaims struct {
	Iss           string          `json:"iss"`
	Aud           json.RawMessage `json:"aud"`
	Azp           string          `json:"azp"`
	Exp           int64           `json:"exp"`
	Nonce         string          `json:"nonce"`
	Sub           string          `json:"sub"`
	Email         string          `json:"email"`
	EmailVerified json.RawMessage `json:"email_verified"`
	Hd            string          `json:"hd"` // Workspace domain of the account
	Name          string          `json:"name"`
}

// Exchange implements OAuthProvider. The ID token comes straight from Google's token endpoint over TLS, so its
// claims are checked (issuer, audience, expiry, nonce) without verifying the signature (OpenID Connect Core 1.0
// §3.1.3.7: TLS server validation may be used instead).
func (g *Google) Exchange(ctx context.Context, redirectURL, code, verifier, nonce string) (Identity, error) {
	endpoint := g.TokenEndpoint
	if endpoint == "" {
		endpoint = "https://oauth2.googleapis.com/token"
	}
	client := g.Client
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	form := url.Values{
		"code":          {code},
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"redirect_uri":  {redirectURL},
		"grant_type":    {"authorization_code"},
		"code_verifier": {verifier},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return Identity{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return Identity{}, fmt.Errorf("google token: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	var tok googleToken
	_ = json.Unmarshal(raw, &tok)
	if resp.StatusCode != http.StatusOK || tok.IDToken == "" {
		return Identity{}, fmt.Errorf("google token: HTTP %d %s %s", resp.StatusCode, tok.Error, tok.ErrorDescription)
	}
	c, err := parseIDToken(tok.IDToken)
	if err != nil {
		return Identity{}, err
	}
	now := time.Now()
	if g.Now != nil {
		now = g.Now()
	}
	switch {
	case c.Iss != "https://accounts.google.com" && c.Iss != "accounts.google.com":
		return Identity{}, fmt.Errorf("google id token: issuer %q", c.Iss)
	case !audienceHas(c.Aud, g.ClientID) || (c.Azp != "" && c.Azp != g.ClientID):
		return Identity{}, errors.New("google id token: wrong audience")
	case now.Unix() >= c.Exp:
		return Identity{}, errors.New("google id token: expired")
	case c.Nonce == "" || c.Nonce != nonce:
		return Identity{}, errors.New("google id token: nonce mismatch")
	case c.Sub == "":
		return Identity{}, errors.New("google id token: no subject")
	}
	return Identity{
		Provider: g.Name(), Subject: c.Sub, Email: c.Email, EmailVerified: isTrue(c.EmailVerified),
		Authoritative: googleOwnsMailbox(c.Email, c.Hd), Name: c.Name,
	}, nil
}

// googleOwnsMailbox: Gmail addresses, and Workspace accounts whose hd claim is the address's domain. Other
// addresses on a Google account were verified once, but the mailbox may have changed hands since.
func googleOwnsMailbox(email, hd string) bool {
	at := strings.LastIndexByte(email, '@')
	if at < 0 {
		return false
	}
	domain := strings.ToLower(email[at+1:])
	if domain == "gmail.com" || domain == "googlemail.com" {
		return true
	}
	return hd != "" && strings.EqualFold(hd, domain)
}

func parseIDToken(t string) (googleClaims, error) {
	parts := strings.Split(t, ".")
	if len(parts) != 3 {
		return googleClaims{}, errors.New("google id token: not a JWT")
	}
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(parts[1], "="))
	if err != nil {
		return googleClaims{}, fmt.Errorf("google id token: %w", err)
	}
	var c googleClaims
	if err := json.Unmarshal(raw, &c); err != nil {
		return googleClaims{}, fmt.Errorf("google id token: %w", err)
	}
	return c, nil
}

func audienceHas(aud json.RawMessage, clientID string) bool {
	var one string
	if json.Unmarshal(aud, &one) == nil {
		return one == clientID
	}
	var many []string
	if json.Unmarshal(aud, &many) == nil {
		for _, a := range many {
			if a == clientID {
				return true
			}
		}
	}
	return false
}

func isTrue(v json.RawMessage) bool {
	var b bool
	if json.Unmarshal(v, &b) == nil {
		return b
	}
	var s string
	return json.Unmarshal(v, &s) == nil && s == "true"
}
