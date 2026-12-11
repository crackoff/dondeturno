package auth

// OAuth sign-in for school staff (§5.3): the provider proves a verified email, then the person gets the same
// dt_session as an SMS or email link. Providers implement OAuthProvider (Google now, more later).
//
//	GET {base}/auth/oauth/{provider}/start     state, nonce and PKCE verifier into a signed 10-minute cookie → provider
//	GET {base}/auth/oauth/{provider}/callback  checks the cookie and state, exchanges the code (nonce checked),
//	                                           signs in, redirects to "/" (the SPA picks the panel or registration)

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Identity is what a provider tells about the person.
type Identity struct {
	Provider      string // "google"
	Subject       string // the provider's stable user id
	Email         string
	EmailVerified bool
	// Authoritative: the provider owns the mailbox (Gmail, or a Workspace domain), so a verified email proves
	// control now, not only at some past verification. Needed to link to an existing account by email.
	Authoritative bool
	Name          string
}

// OAuthProvider is one sign-in provider.
type OAuthProvider interface {
	// Name is the path segment and the user_identities.provider value ("google").
	Name() string
	// AuthURL is where the browser signs in. challenge is the PKCE S256 challenge of the verifier.
	AuthURL(redirectURL, state, nonce, challenge string) string
	// Exchange trades the callback code for the identity; it must check that the ID token carries nonce.
	Exchange(ctx context.Context, redirectURL, code, verifier, nonce string) (Identity, error)
}

// OAuth settings.
const (
	OAuthStateTTL   = 10 * time.Minute
	oauthCookieName = "dt_oauth"
	// Where the SPA shows school sign-in; errors come back as ?error=oauth | oauth_unverified | oauth_email.
	// A successful sign-in lands there too: the page sends signed-in staff on (remembered page or start page).
	oauthFailPath = "/escuela"
	oauthDonePath = "/escuela"
)

// LimitOAuthPerIP limits OAuth callbacks (each one costs a call to the provider).
var LimitOAuthPerIP = Limit{20, 10 * time.Minute}

// ErrOAuthUnverified is returned when the provider's email is missing or not verified.
var ErrOAuthUnverified = apperr.Forbidden("oauth_unverified", "the provider did not verify this email")

// ErrOAuthEmailProof is returned for a new identity whose provider does not own the mailbox (a non-Gmail,
// non-Workspace address): the address may have changed hands since the provider verified it, so the person signs
// in with the email link instead (current proof of the mailbox).
var ErrOAuthEmailProof = apperr.Conflict("oauth_email", "the provider does not own this mailbox; sign in with the email link")

// OAuthProviders lists the configured provider names, sorted.
func (s *Service) OAuthProviders() []string {
	names := make([]string, 0, len(s.OAuth))
	for n := range s.OAuth {
		names = append(names, n)
	}
	sort.Strings(names)
	return names
}

type oauthState struct {
	Provider string `json:"p"`
	State    string `json:"s"`
	Nonce    string `json:"n"`
	Verifier string `json:"v"`
	Expires  int64  `json:"e"` // unix seconds
}

// stateKey signs the OAuth cookie. It is random per process: a restart only cancels sign-ins in progress.
func (s *Service) stateKey() []byte {
	s.stateKeyOnce.Do(func() {
		s.stateKeyBytes = make([]byte, 32)
		if _, err := rand.Read(s.stateKeyBytes); err != nil {
			panic(err)
		}
	})
	return s.stateKeyBytes
}

func (s *Service) signState(st oauthState) (string, error) {
	raw, err := json.Marshal(st)
	if err != nil {
		return "", err
	}
	payload := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, s.stateKey())
	mac.Write([]byte(payload))
	return payload + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

func (s *Service) readState(v string, now time.Time) (oauthState, bool) {
	payload, sig, ok := strings.Cut(v, ".")
	if !ok || len(v) > 2048 {
		return oauthState{}, false
	}
	got, err := base64.RawURLEncoding.DecodeString(sig)
	if err != nil {
		return oauthState{}, false
	}
	mac := hmac.New(sha256.New, s.stateKey())
	mac.Write([]byte(payload))
	if !hmac.Equal(got, mac.Sum(nil)) {
		return oauthState{}, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil {
		return oauthState{}, false
	}
	var st oauthState
	if err := json.Unmarshal(raw, &st); err != nil || now.Unix() >= st.Expires {
		return oauthState{}, false
	}
	return st, true
}

func randomToken() string {
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b[:])
}

// PKCEChallenge is the S256 challenge of a verifier.
func PKCEChallenge(verifier string) string {
	h := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(h[:])
}

func (s *Service) oauthCookie(value string, maxAge int, path string) *http.Cookie {
	return &http.Cookie{
		Name: oauthCookieName, Value: value, Path: path, MaxAge: maxAge,
		HttpOnly: true, Secure: s.Config.CookieSecure(), SameSite: http.SameSiteLaxMode,
	}
}

func (s *Service) redirectURL(base, provider string) string {
	return s.Config.PublicURL + base + "/auth/oauth/" + provider + "/callback"
}

// OAuthStart handles GET {base}/auth/oauth/{provider}/start.
func (s *Service) OAuthStart(base string, log *slog.Logger) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, ok := s.OAuth[r.PathValue("provider")]
		if !ok {
			http.Redirect(w, r, oauthFailPath+"?error=oauth", http.StatusSeeOther)
			return
		}
		st := oauthState{
			Provider: p.Name(), State: randomToken(), Nonce: randomToken(), Verifier: randomToken(),
			Expires: s.now().Add(OAuthStateTTL).Unix(),
		}
		v, err := s.signState(st)
		if err != nil {
			log.Error("oauth state", "err", err)
			http.Redirect(w, r, oauthFailPath+"?error=oauth", http.StatusSeeOther)
			return
		}
		http.SetCookie(w, s.oauthCookie(v, int(OAuthStateTTL.Seconds()), base+"/auth/oauth/"))
		http.Redirect(w, r, p.AuthURL(s.redirectURL(base, p.Name()), st.State, st.Nonce, PKCEChallenge(st.Verifier)), http.StatusFound)
	})
}

// OAuthCallback handles GET {base}/auth/oauth/{provider}/callback.
func (s *Service) OAuthCallback(base string, log *slog.Logger) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookiePath := base + "/auth/oauth/"
		http.SetCookie(w, s.oauthCookie("", -1, cookiePath)) // single use, whatever happens next
		fail := func(code string) {
			http.Redirect(w, r, oauthFailPath+"?error="+url.QueryEscape(code), http.StatusSeeOther)
		}
		ri := requestFrom(r)
		p, ok := s.OAuth[r.PathValue("provider")]
		if !ok {
			fail("oauth")
			return
		}
		qv := r.URL.Query()
		if qv.Get("error") != "" { // the person cancelled at the provider
			http.Redirect(w, r, oauthFailPath, http.StatusSeeOther)
			return
		}
		c, err := r.Cookie(oauthCookieName)
		if err != nil {
			fail("oauth")
			return
		}
		st, ok := s.readState(c.Value, s.now())
		if !ok || st.Provider != p.Name() || subtle.ConstantTimeCompare([]byte(st.State), []byte(qv.Get("state"))) != 1 {
			fail("oauth")
			return
		}
		code := qv.Get("code")
		if code == "" || len(code) > 2048 {
			fail("oauth")
			return
		}
		if !s.Limiter.Allow("oauth:ip:"+ri.IP, LimitOAuthPerIP.N, LimitOAuthPerIP.Window) {
			fail("rate_limited")
			return
		}
		id, err := p.Exchange(r.Context(), s.redirectURL(base, p.Name()), code, st.Verifier, st.Nonce)
		if err != nil {
			log.Warn("oauth exchange failed", "provider", p.Name(), "err", err)
			fail("oauth")
			return
		}
		res, err := s.SignInWithIdentity(r.Context(), id, ri.UserAgent)
		if errors.Is(err, ErrOAuthUnverified) || errors.Is(err, ErrEmailInvalid) {
			fail("oauth_unverified")
			return
		}
		if errors.Is(err, ErrOAuthEmailProof) {
			fail("oauth_email")
			return
		}
		if err != nil {
			log.Error("oauth sign-in failed", "provider", p.Name(), "err", err)
			fail("oauth")
			return
		}
		if ri.SessionToken != "" { // replaces whoever was signed in on this browser
			if err := s.Logout(r.Context(), ri.SessionToken); err != nil {
				log.Warn("oauth: old session not deleted", "err", err)
			}
		}
		http.SetCookie(w, s.Cookie(res.SessionToken, res.ExpiresAt))
		http.Redirect(w, r, oauthDonePath, http.StatusSeeOther)
	})
}

// SignInWithIdentity signs in the person a provider identified (verified emails only). The identity is linked to
// the user with that email, or to a new one; the dt_session is created as by Redeem. A new identity is linked or
// creates a user only when the provider owns the mailbox (Identity.Authoritative); otherwise ErrOAuthEmailProof,
// for new users and unopened email-link requests too. Identities linked earlier sign in as before.
func (s *Service) SignInWithIdentity(ctx context.Context, id Identity, userAgent string) (*Redeemed, error) {
	if !id.EmailVerified || id.Email == "" || id.Subject == "" || id.Provider == "" {
		return nil, ErrOAuthUnverified
	}
	addr, err := NormalizeEmail(id.Email)
	if err != nil {
		return nil, err
	}
	name := strings.TrimSpace(id.Name)
	if r := []rune(name); len(r) > 120 {
		name = string(r[:120])
	}
	now := s.now()
	var out Redeemed
	err = database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var userID uint64
		ident, err := q.GetIdentity(ctx, store.GetIdentityParams{Provider: id.Provider, ProviderUserID: id.Subject})
		switch {
		case err == nil:
			userID = ident.UserID
			if err := q.TouchIdentity(ctx, store.TouchIdentityParams{
				Email: nullString(addr), Name: nullString(name), LastLoginAt: sql.NullTime{Time: now, Valid: true}, ID: ident.ID,
			}); err != nil {
				return err
			}
		case errors.Is(err, sql.ErrNoRows):
			if !id.Authoritative {
				return ErrOAuthEmailProof
			}
			u, err := q.GetUserByEmail(ctx, addr)
			switch {
			case err == nil:
				userID = u.ID
			case errors.Is(err, sql.ErrNoRows):
				nid, err := q.UpsertUserByEmail(ctx, addr)
				if err != nil {
					return err
				}
				userID = uint64(nid)
			default:
				return err
			}
			if _, err := q.CreateIdentity(ctx, store.CreateIdentityParams{
				UserID: userID, Provider: id.Provider, ProviderUserID: id.Subject,
				Email: nullString(addr), Name: nullString(name), LastLoginAt: sql.NullTime{Time: now, Valid: true},
			}); err != nil {
				return err
			}
		default:
			return err
		}
		u, err := q.GetUserByID(ctx, userID)
		if err != nil {
			return err
		}
		verified := sql.NullTime{Time: now, Valid: true}
		switch {
		case !u.Email.Valid:
			// A user known only by phone (an identity linked earlier): give them the address unless it is taken.
			if err := q.SetUserEmailIfEmpty(ctx, store.SetUserEmailIfEmptyParams{Email: nullString(addr), VerifiedAt: verified, ID: userID}); err != nil && !database.IsDuplicate(err) {
				return err
			}
		case strings.EqualFold(u.Email.String, addr):
			if err := q.SetUserEmailVerified(ctx, store.SetUserEmailVerifiedParams{EmailVerifiedAt: verified, ID: userID}); err != nil {
				return err
			}
		}
		r, err := startSession(ctx, q, userID, now, userAgent)
		if err != nil {
			return err
		}
		out = r
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func nullString(v string) sql.NullString { return sql.NullString{String: v, Valid: v != ""} }
