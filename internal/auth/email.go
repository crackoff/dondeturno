package auth

// Email sign-in for school staff (§5.3): a single-use link like the SMS one, sent through the email outbox.

import (
	"context"
	"database/sql"
	"net/mail"
	"strings"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/database"
	"dondeturno/internal/email"
	"dondeturno/internal/store"
)

// Rate limits of POST /auth/email-link (on top of email.MaxPerAddressPerDay).
var (
	LimitEmailPerAddress = Limit{3, time.Hour}
	LimitEmailPerIP      = Limit{10, time.Hour}
)

// Errors of the email and OAuth sign-in.
var (
	ErrEmailInvalid  = apperr.BadRequest("email_invalid", "not a valid email address")
	ErrCaptchaFailed = apperr.BadRequest("captcha_failed", "captcha check failed")
)

// NormalizeEmail trims and lowercases an address and checks that it is a plain one (name@domain.tld).
func NormalizeEmail(raw string) (string, error) {
	e := strings.ToLower(strings.TrimSpace(raw))
	if len(e) < 6 || len(e) > 254 || strings.ContainsAny(e, " \t\r\n\"(),:;<>[]\\") {
		return "", ErrEmailInvalid
	}
	a, err := mail.ParseAddress(e)
	if err != nil || a.Address != e || a.Name != "" {
		return "", ErrEmailInvalid
	}
	at := strings.LastIndexByte(e, '@')
	local, domain := e[:at], e[at+1:]
	if local == "" || len(local) > 64 || strings.Contains(local, "@") ||
		!strings.Contains(domain, ".") || strings.HasPrefix(domain, ".") || strings.HasSuffix(domain, ".") ||
		strings.HasPrefix(domain, "-") || strings.Contains(domain, "..") {
		return "", ErrEmailInvalid
	}
	if tld := domain[strings.LastIndexByte(domain, '.')+1:]; len(tld) < 2 {
		return "", ErrEmailInvalid
	}
	return e, nil
}

// RequestEmailLink sends a sign-in link by email (POST /auth/email-link). An unknown address gets a new user,
// whose email is verified when the link is opened. captcha is the Turnstile token (checked when configured).
func (s *Service) RequestEmailLink(ctx context.Context, raw, captcha, ip string) error {
	if !s.EmailLinkEnabled() {
		return ErrEmailSignInUnavailable
	}
	if !s.Limiter.Allow("email-link:ip:"+ip, LimitEmailPerIP.N, LimitEmailPerIP.Window) {
		return apperr.ErrRateLimited
	}
	addr, err := NormalizeEmail(raw)
	if err != nil {
		return err
	}
	if err := s.Captcha.Verify(ctx, captcha, ip); err != nil {
		return err
	}
	if !s.Limiter.Allow("email-link:addr:"+addr, LimitEmailPerAddress.N, LimitEmailPerAddress.Window) {
		return apperr.ErrRateLimited
	}
	now := s.now()
	return database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		id, err := q.UpsertUserByEmail(ctx, addr)
		if err != nil {
			return err
		}
		code, err := createToken(ctx, q, uint64(id), 0, store.LoginTokensPurposeEmail, now.Add(LoginTTL))
		if err != nil {
			return err
		}
		m := email.SignIn(addr, s.EmailLink(code), s.Config.PublicURL)
		m.ExpiresAt = now.Add(LoginTTL)
		return email.Enqueue(ctx, q, m, now)
	})
}
