// Package auth implements sign-in (SMS links for everyone; Google and email links for school staff), sessions,
// rate limits and the authorization middleware (§5).
package auth

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"sync"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/config"
	"dondeturno/internal/database"
	"dondeturno/internal/phone"
	"dondeturno/internal/sms"
	"dondeturno/internal/store"
)

// Lifetimes and limits (§5.2).
const (
	InviteTTL      = 7 * 24 * time.Hour
	LoginTTL       = 15 * time.Minute
	SessionTTL     = 180 * 24 * time.Hour
	SessionRefresh = time.Hour // sliding expiry is pushed at most once per hour
	CookieName     = "dt_session"
)

// Rate limits.
var (
	LimitRequestPerPhone = Limit{3, time.Hour}
	LimitRequestPerIP    = Limit{10, time.Hour}
	LimitRedeemPerIP     = Limit{10, 10 * time.Minute}
	LimitResendPerMember = Limit{3, time.Hour}
)

// Limit is N hits per window.
type Limit struct {
	N      int
	Window time.Duration
}

// Errors of the auth endpoints (codes agreed with the frontend).
var (
	ErrPhoneInvalid             = apperr.BadRequest("phone_invalid", "not a valid mobile number")
	ErrPhoneCountryNotSupported = apperr.BadRequest("phone_country_not_supported", "phone country not supported")
	ErrPhoneNotFound            = apperr.NotFound("phone_not_found", "no account with this phone")
	ErrCodeInvalid              = apperr.BadRequest("code_invalid", "invalid link code")
	ErrLinkExpired              = apperr.Gone("link_expired", "link expired")
	ErrLinkUsed                 = apperr.Gone("link_used", "link already used")
)

// ErrEmailSignInUnavailable is returned by the email-link request while school email sign-in is off (production
// without DT_RESEND_API_KEY or without Turnstile).
var ErrEmailSignInUnavailable = apperr.New(http.StatusServiceUnavailable, "email_signin_unavailable", "school email sign-in is not available yet")

// Service holds auth dependencies.
type Service struct {
	DB      *sql.DB
	Config  config.Config
	Limiter *Limiter
	Now     func() time.Time // nil → time.Now
	// Captcha checks Turnstile tokens; nil = off (development, tests).
	Captcha *Turnstile
	// OAuth providers by name ("google"); empty = no OAuth sign-in.
	OAuth map[string]OAuthProvider

	stateKeyOnce  sync.Once
	stateKeyBytes []byte
}

// CaptchaReady reports whether requests guarded by Turnstile may run: the check is configured, or this is not
// production (development and tests run without it). Production never takes them unchecked.
func (s *Service) CaptchaReady() bool {
	return (s.Captcha != nil && s.Captcha.Secret != "") || !s.Config.Production()
}

// EmailLinkEnabled reports whether school staff can ask for a sign-in link by email: emails can go out
// (never to the log in production) and the request is guarded by Turnstile.
func (s *Service) EmailLinkEnabled() bool { return s.Config.EmailEnabled() && s.CaptchaReady() }

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC().Truncate(time.Millisecond)
	}
	return database.Now()
}

// ParsePhone converts a {country, phone} pair to E.164 with API errors.
func ParsePhone(country, typed string) (string, error) {
	e, err := phone.Parse(country, typed)
	switch {
	case errors.Is(err, phone.ErrCountryNotSupported):
		return "", ErrPhoneCountryNotSupported
	case err != nil:
		return "", ErrPhoneInvalid
	}
	return e, nil
}

// Link builds the SMS short link for a code.
func (s *Service) Link(code string) string { return s.Config.LinkBase() + "/l/" + code }

// EmailLink is the link in sign-in emails: the same page, marked so it can still offer the school sign-in after
// the token is gone (expired links are deleted by the cleanup job).
func (s *Service) EmailLink(code string) string { return s.Link(code) + "?via=email" }

// RequestLink sends a login link to a known phone (POST /auth/request-link).
func (s *Service) RequestLink(ctx context.Context, country, typed, locale, ip string) error {
	if !s.Limiter.Allow("request-link:ip:"+ip, LimitRequestPerIP.N, LimitRequestPerIP.Window) {
		return apperr.ErrRateLimited
	}
	e164, err := ParsePhone(country, typed)
	if err != nil {
		return err
	}
	if !s.Limiter.Allow("request-link:phone:"+e164, LimitRequestPerPhone.N, LimitRequestPerPhone.Window) {
		return apperr.ErrRateLimited
	}
	q := store.New(s.DB)
	u, err := q.GetUserByPhone(ctx, e164)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrPhoneNotFound
	}
	if err != nil {
		return err
	}
	if !u.IsPlatformOwner {
		n, err := q.CountMembershipsForUser(ctx, u.ID)
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrPhoneNotFound
		}
	}
	saveLocale := (locale == "es" || locale == "en") && locale != string(u.Locale)
	if locale != "es" && locale != "en" {
		locale = string(u.Locale)
	}
	now := s.now()
	return database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		// The login screen's language becomes the saved one, so the SPA keeps it after redeem.
		if saveLocale {
			if err := q.SetUserLocale(ctx, store.SetUserLocaleParams{Locale: store.UsersLocale(locale), ID: u.ID}); err != nil {
				return err
			}
		}
		code, err := createToken(ctx, q, u.ID, 0, store.LoginTokensPurposeLogin, now.Add(LoginTTL))
		if err != nil {
			return err
		}
		return sms.Enqueue(ctx, q, u.PhoneE164.String, sms.LoginText(locale, s.Link(code)), now)
	})
}

// Invite is what IssueInvite needs to word the SMS.
type Invite struct {
	UserID  uint64
	Phone   string // E.164
	GymID   uint64
	GymName string
	// Role selects the text: "student" → InviteText, "admin"/"teacher" → StaffInviteText.
	Role string
}

// IssueInvite creates an invite token (7 days), revokes older unused invites of the user from this gym and queues the
// Spanish invite SMS. Call it inside the transaction that creates or changes the membership (phase 2:
// students, staff, platform first admin, "Reenviar link"). Returns the link (useful in tests).
func (s *Service) IssueInvite(ctx context.Context, q *store.Queries, inv Invite) (string, error) {
	now := s.now()
	// Before the token row (it references the gym): see sms.LockGymInvites.
	if err := sms.LockGymInvites(ctx, q, inv.GymID); err != nil {
		return "", err
	}
	if err := q.RevokeUnusedInvites(ctx, store.RevokeUnusedInvitesParams{
		Now: sql.NullTime{Time: now, Valid: true}, UserID: inv.UserID, GymID: sql.NullInt64{Int64: int64(inv.GymID), Valid: true},
	}); err != nil {
		return "", err
	}
	code, err := createToken(ctx, q, inv.UserID, inv.GymID, store.LoginTokensPurposeInvite, now.Add(InviteTTL))
	if err != nil {
		return "", err
	}
	link := s.Link(code)
	body := sms.InviteText(inv.GymName, link)
	if inv.Role == "admin" || inv.Role == "teacher" {
		body = sms.StaffInviteText(inv.GymName, inv.Role, link)
	}
	if err := sms.EnqueueInvite(ctx, q, inv.GymID, inv.Phone, body, now); err != nil {
		return "", err
	}
	return link, nil
}

func createToken(ctx context.Context, q *store.Queries, userID, gymID uint64, purpose store.LoginTokensPurpose, exp time.Time) (string, error) {
	for range 5 {
		code := NewCode()
		_, err := q.CreateLoginToken(ctx, store.CreateLoginTokenParams{
			UserID:    userID,
			GymID:     sql.NullInt64{Int64: int64(gymID), Valid: gymID != 0},
			CodeHash:  HashCode(code),
			Purpose:   purpose,
			ExpiresAt: exp,
		})
		if database.IsDuplicate(err) {
			continue // 40-bit collision, try another code
		}
		return code, err
	}
	return "", errors.New("could not create a unique link code")
}

// Redeemed is the result of a successful redeem.
type Redeemed struct {
	User         store.User
	SessionToken string
	ExpiresAt    time.Time
}

// Redeem checks a code and starts a session (POST /auth/redeem).
func (s *Service) Redeem(ctx context.Context, rawCode, ip, userAgent string) (*Redeemed, error) {
	if !s.Limiter.Allow("redeem:ip:"+ip, LimitRedeemPerIP.N, LimitRedeemPerIP.Window) {
		return nil, apperr.ErrRateLimited
	}
	code := NormalizeCode(rawCode)
	if code == "" {
		return nil, ErrCodeInvalid
	}
	if len(userAgent) > 255 {
		userAgent = userAgent[:255]
	}
	now := s.now()
	var out Redeemed
	// Token state errors must be returned after the transaction is rolled back; keep them apart from DB errors.
	var stateErr error
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		t, err := q.GetLoginTokenByHashForUpdate(ctx, HashCode(code))
		if errors.Is(err, sql.ErrNoRows) {
			stateErr = ErrCodeInvalid
			return stateErr
		}
		if err != nil {
			return err
		}
		// The SPA shows the school screen ("Este link ya no sirve") for email links.
		channel := map[string]any{"channel": "sms"}
		if t.Purpose == store.LoginTokensPurposeEmail {
			channel["channel"] = "email"
		}
		switch {
		case t.UsedAt.Valid:
			stateErr = ErrLinkUsed.WithDetails(channel)
		case t.RevokedAt.Valid, !now.Before(t.ExpiresAt):
			stateErr = ErrLinkExpired.WithDetails(channel)
		}
		if stateErr != nil {
			return stateErr
		}
		if err := q.MarkLoginTokenUsed(ctx, store.MarkLoginTokenUsedParams{UsedAt: sql.NullTime{Time: now, Valid: true}, ID: t.ID}); err != nil {
			return err
		}
		if t.Purpose == store.LoginTokensPurposeEmail { // opening the emailed link proves the address
			if err := q.SetUserEmailVerified(ctx, store.SetUserEmailVerifiedParams{EmailVerifiedAt: sql.NullTime{Time: now, Valid: true}, ID: t.UserID}); err != nil {
				return err
			}
		}
		r, err := startSession(ctx, q, t.UserID, now, userAgent)
		if err != nil {
			return err
		}
		out = r
		return nil
	})
	if stateErr != nil {
		return nil, stateErr
	}
	if err != nil {
		return nil, err
	}
	return &out, nil
}

// startSession creates the dt_session of a user who just proved who they are (link or OAuth), inside the
// sign-in transaction.
func startSession(ctx context.Context, q *store.Queries, userID uint64, now time.Time, userAgent string) (Redeemed, error) {
	if len(userAgent) > 255 {
		userAgent = userAgent[:255]
	}
	token := NewSessionToken()
	exp := now.Add(SessionTTL)
	if _, err := q.CreateAuthSession(ctx, store.CreateAuthSessionParams{
		UserID: userID, TokenHash: HashSessionToken(token), CreatedAt: now, LastSeenAt: now, ExpiresAt: exp, UserAgent: userAgent,
	}); err != nil {
		return Redeemed{}, err
	}
	if err := q.SetUserLastLogin(ctx, store.SetUserLastLoginParams{LastLoginAt: sql.NullTime{Time: now, Valid: true}, ID: userID}); err != nil {
		return Redeemed{}, err
	}
	if err := q.MarkUserMembershipsFirstLogin(ctx, store.MarkUserMembershipsFirstLoginParams{FirstLoginAt: sql.NullTime{Time: now, Valid: true}, UserID: userID}); err != nil {
		return Redeemed{}, err
	}
	u, err := q.GetUserByID(ctx, userID)
	if err != nil {
		return Redeemed{}, err
	}
	return Redeemed{User: u, SessionToken: token, ExpiresAt: exp}, nil
}

// Logout deletes the session of the token (no-op for unknown tokens).
func (s *Service) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	return store.New(s.DB).DeleteAuthSessionByHash(ctx, HashSessionToken(token))
}

// Resolved is a valid session.
type Resolved struct {
	SessionID uint64
	User      store.User
	// Refreshed is set when the sliding expiry was pushed; the cookie must be re-sent with ExpiresAt.
	Refreshed bool
	ExpiresAt time.Time
}

// ResolveSession looks up a cookie token; returns nil, nil when it is missing, unknown or expired.
func (s *Service) ResolveSession(ctx context.Context, token string) (*Resolved, error) {
	if token == "" || len(token) > 100 {
		return nil, nil
	}
	now := s.now()
	q := store.New(s.DB)
	row, err := q.GetAuthSessionByHash(ctx, store.GetAuthSessionByHashParams{TokenHash: HashSessionToken(token), ExpiresAt: now})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	res := &Resolved{SessionID: row.AuthSession.ID, User: row.User, ExpiresAt: row.AuthSession.ExpiresAt}
	if now.Sub(row.AuthSession.LastSeenAt) >= SessionRefresh {
		exp := now.Add(SessionTTL)
		if err := q.TouchAuthSession(ctx, store.TouchAuthSessionParams{LastSeenAt: now, ExpiresAt: exp, ID: row.AuthSession.ID}); err != nil {
			return nil, err
		}
		res.Refreshed, res.ExpiresAt = true, exp
	}
	return res, nil
}
