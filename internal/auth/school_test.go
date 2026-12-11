package auth_test

// School staff sign-in (§5.3): email link and Google.

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/auth"
	"dondeturno/internal/store"
)

var emailSeq atomic.Int64

func newEmail() string { return fmt.Sprintf("profe%d@escuela-test.uy", emailSeq.Add(1)) }

// lastEmailCode reads the newest email to the address and returns its link code and text body.
func lastEmailCode(t *testing.T, env *apitest.Env, addr string) (string, string) {
	t.Helper()
	msgs, err := store.New(env.DB).ListEmailForAddress(context.Background(), addr)
	if err != nil || len(msgs) == 0 {
		t.Fatalf("no email for %s (err %v)", addr, err)
	}
	m := msgs[len(msgs)-1]
	c := linkRe.FindStringSubmatch(m.TextBody)
	if c == nil {
		t.Fatalf("no link in %q", m.TextBody)
	}
	if !strings.Contains(m.HtmlBody, "/l/"+c[1]) {
		t.Fatalf("html body lacks the link: %s", m.HtmlBody)
	}
	return c[1], m.TextBody
}

func errorDetails(t *testing.T, res *apitest.Response) map[string]any {
	t.Helper()
	var e api.Error
	res.JSON(t, &e)
	if e.Error.Details == nil {
		return map[string]any{}
	}
	return *e.Error.Details
}

func TestEmailLinkFlow(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	addr := newEmail()

	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": "  " + strings.ToUpper(addr) + " "}, "").Expect(t, 204)
	code, text := lastEmailCode(t, env, addr)
	if !strings.Contains(text, "http://localhost:8080/l/"+code) {
		t.Fatalf("unexpected email text %q", text)
	}
	u, err := store.New(env.DB).GetUserByEmail(context.Background(), addr)
	if err != nil || u.PhoneE164.Valid || u.EmailVerifiedAt.Valid {
		t.Fatalf("user before redeem %+v (err %v)", u, err)
	}

	res := env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").Expect(t, 200)
	c := res.Cookie(auth.CookieName)
	if c == nil || c.Value == "" {
		t.Fatal("no session cookie")
	}
	var me api.Me
	res.JSON(t, &me)
	if me.User.Id != int64(u.ID) || me.User.Phone != nil || me.User.Email == nil || *me.User.Email != addr ||
		!me.User.EmailVerified || len(me.Memberships) != 0 {
		t.Fatalf("bad me %+v", me)
	}
	if !strings.Contains(string(res.Body), `"phone":null`) {
		t.Fatalf("phone should be null: %s", res.Body)
	}

	// Single use; the error says it was an email link, so the SPA offers a new one.
	res = env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").ExpectError(t, 410, "link_used")
	if d := errorDetails(t, res); d["channel"] != "email" {
		t.Fatalf("details %v", d)
	}
	// 15 minutes.
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").Expect(t, 204)
	code2, _ := lastEmailCode(t, env, addr)
	env.Clock.Advance(auth.LoginTTL + time.Second)
	res = env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code2}, "").ExpectError(t, 410, "link_expired")
	if d := errorDetails(t, res); d["channel"] != "email" {
		t.Fatalf("details %v", d)
	}

	// SMS links say so too.
	nat, e164, _, _ := student(t, env)
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat}, "").Expect(t, 204)
	sms, _ := lastCode(t, env.DB, e164)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": sms}, "").Expect(t, 200)
	res = env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": sms}, "").ExpectError(t, 410, "link_used")
	if d := errorDetails(t, res); d["channel"] != "sms" {
		t.Fatalf("details %v", d)
	}
}

func TestEmailLinkErrors(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	for _, bad := range []string{"nope", "a@b", "Ana <ana@example.com>", "ana@@example.com", "ana@example..com", "ana@-x.com"} {
		res := env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": bad}, "")
		if res.Status != 400 || (res.ErrorCode() != "email_invalid" && res.ErrorCode() != "validation_failed") {
			t.Fatalf("%q: %d %s", bad, res.Status, res.Body)
		}
	}
	addr := newEmail()
	for i := 0; i < auth.LimitEmailPerAddress.N; i++ {
		env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").Expect(t, 204)
	}
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").ExpectError(t, 429, "rate_limited")
	env.Clock.Advance(auth.LimitEmailPerAddress.Window + time.Second)
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").Expect(t, 204)
}

func TestEmailLinkCaptcha(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	var gotIP atomic.Value
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		gotIP.Store(r.PostForm.Get("remoteip"))
		ok := r.PostForm.Get("secret") == "sekret" && r.PostForm.Get("response") == "good-token"
		_ = json.NewEncoder(w).Encode(map[string]any{"success": ok})
	}))
	defer ts.Close()
	env.Auth.Captcha = &auth.Turnstile{Secret: "sekret", VerifyURL: ts.URL}

	addr := newEmail()
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").ExpectError(t, 400, "captcha_failed")
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr, "turnstile_token": "bad"}, "").ExpectError(t, 400, "captcha_failed")
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr, "turnstile_token": "good-token"}, "").Expect(t, 204)
	if gotIP.Load() != "192.0.2.10" {
		t.Fatalf("remoteip %v", gotIP.Load())
	}
}

// fakeGoogle is Google's token endpoint for tests: it checks the PKCE verifier and returns an unsigned ID token.
type fakeGoogle struct {
	t         *testing.T
	challenge atomic.Value // from the start redirect
	nonce     atomic.Value
	claims    atomic.Value // map[string]any overrides
}

func (f *fakeGoogle) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	_ = r.ParseForm()
	sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	if base64.RawURLEncoding.EncodeToString(sum[:]) != f.challenge.Load() || r.PostForm.Get("code") != "good-code" ||
		r.PostForm.Get("client_secret") != "csecret" || !strings.HasSuffix(r.PostForm.Get("redirect_uri"), "/api/v1/auth/oauth/google/callback") {
		w.WriteHeader(400)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "invalid_grant"})
		return
	}
	c := map[string]any{
		"iss": "https://accounts.google.com", "aud": "cid", "azp": "cid", "exp": time.Now().Add(time.Hour).Unix(),
		"nonce": f.nonce.Load(), "sub": "1001", "email": "valen@escuela-test.uy", "email_verified": true, "name": "Valentina Ruiz",
		"hd": "escuela-test.uy", // a Workspace account: Google owns the mailbox
	}
	if o, ok := f.claims.Load().(map[string]any); ok {
		for k, v := range o {
			c[k] = v
		}
	}
	payload, _ := json.Marshal(c)
	tok := "eyJhbGciOiJub25lIn0." + base64.RawURLEncoding.EncodeToString(payload) + ".sig"
	_ = json.NewEncoder(w).Encode(map[string]any{"id_token": tok, "access_token": "x", "token_type": "Bearer"})
}

// googleSignIn runs start → callback and returns the callback response.
func googleSignIn(t *testing.T, env *apitest.Env, f *fakeGoogle, code string, tamperState bool) *apitest.Response {
	t.Helper()
	res := env.Do("GET", "/api/v1/auth/oauth/google/start", nil, "").Expect(t, 302)
	loc, err := url.Parse(res.Header.Get("Location"))
	if err != nil || loc.Host != "accounts.example" {
		t.Fatalf("start redirect %q", res.Header.Get("Location"))
	}
	q := loc.Query()
	if q.Get("client_id") != "cid" || q.Get("code_challenge_method") != "S256" || q.Get("scope") != "openid email profile" ||
		q.Get("redirect_uri") != "http://localhost:8080/api/v1/auth/oauth/google/callback" {
		t.Fatalf("auth url %s", loc)
	}
	f.challenge.Store(q.Get("code_challenge"))
	f.nonce.Store(q.Get("nonce"))
	st := res.Cookie("dt_oauth")
	if st == nil || !st.HttpOnly || st.Path != "/api/v1/auth/oauth/" || st.MaxAge <= 0 {
		t.Fatalf("state cookie %+v", st)
	}
	state := q.Get("state")
	if tamperState {
		state += "x"
	}
	return env.Do("GET", "/api/v1/auth/oauth/google/callback?state="+url.QueryEscape(state)+"&code="+code, nil, "",
		"Cookie", "dt_oauth="+st.Value)
}

func TestGoogleSignIn(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	f := &fakeGoogle{t: t}
	ts := httptest.NewServer(f)
	defer ts.Close()
	env.Auth.OAuth = map[string]auth.OAuthProvider{
		"google": &auth.Google{ClientID: "cid", ClientSecret: "csecret", AuthEndpoint: "https://accounts.example/auth", TokenEndpoint: ts.URL},
	}
	var opts api.AuthOptions
	env.Do("GET", "/api/v1/auth/options", nil, "").Expect(t, 200).JSON(t, &opts)
	if len(opts.Providers) != 1 || opts.Providers[0] != "google" || opts.TurnstileSiteKey != nil {
		t.Fatalf("options %+v", opts)
	}

	// A person who already used the email link with the same address gets the same account.
	addr := "valen@escuela-test.uy"
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").Expect(t, 204)
	before, err := store.New(env.DB).GetUserByEmail(context.Background(), addr)
	if err != nil {
		t.Fatal(err)
	}

	res := googleSignIn(t, env, f, "good-code", false)
	if res.Status != 303 || res.Header.Get("Location") != "/escuela" {
		t.Fatalf("callback %d %q", res.Status, res.Header.Get("Location"))
	}
	if c := res.Cookie("dt_oauth"); c == nil || c.MaxAge >= 0 {
		t.Fatalf("state cookie not cleared %+v", c)
	}
	sess := res.Cookie(auth.CookieName)
	if sess == nil || sess.Value == "" {
		t.Fatal("no session")
	}
	var me api.Me
	env.Do("GET", "/api/v1/me", nil, sess.Value).Expect(t, 200).JSON(t, &me)
	if me.User.Id != int64(before.ID) || me.User.Email == nil || *me.User.Email != addr || !me.User.EmailVerified || me.User.Phone != nil {
		t.Fatalf("me %+v", me.User)
	}
	ids, err := store.New(env.DB).GetIdentity(context.Background(), store.GetIdentityParams{Provider: "google", ProviderUserID: "1001"})
	if err != nil || ids.UserID != before.ID {
		t.Fatalf("identity %+v (err %v)", ids, err)
	}

	// Second sign-in finds the identity even after the Google address changed.
	f.claims.Store(map[string]any{"email": "valentina@escuela-test.uy"})
	res = googleSignIn(t, env, f, "good-code", false)
	if res.Status != 303 || res.Header.Get("Location") != "/escuela" {
		t.Fatalf("second callback %d %q", res.Status, res.Header.Get("Location"))
	}
	env.Do("GET", "/api/v1/me", nil, res.Cookie(auth.CookieName).Value).Expect(t, 200).JSON(t, &me)
	if me.User.Id != int64(before.ID) {
		t.Fatalf("second sign-in made another user: %+v", me.User)
	}

	fail := func(res *apitest.Response, want string) {
		t.Helper()
		if res.Status != 303 || res.Header.Get("Location") != want || res.Cookie(auth.CookieName) != nil {
			t.Fatalf("got %d %q, want %q", res.Status, res.Header.Get("Location"), want)
		}
	}
	fail(googleSignIn(t, env, f, "good-code", true), "/escuela?error=oauth") // state mismatch
	fail(googleSignIn(t, env, f, "bad-code", false), "/escuela?error=oauth") // token endpoint refuses
	// No state cookie at all.
	fail(env.Do("GET", "/api/v1/auth/oauth/google/callback?state=x&code=good-code", nil, ""), "/escuela?error=oauth")
	// Cancelled at Google.
	fail(env.Do("GET", "/api/v1/auth/oauth/google/callback?error=access_denied", nil, ""), "/escuela")
	// Unverified email, wrong audience, wrong nonce.
	f.claims.Store(map[string]any{"sub": "2002", "email": "otra@escuela-test.uy", "email_verified": false})
	fail(googleSignIn(t, env, f, "good-code", false), "/escuela?error=oauth_unverified")
	f.claims.Store(map[string]any{"sub": "2003", "aud": "someone-else", "azp": "someone-else"})
	fail(googleSignIn(t, env, f, "good-code", false), "/escuela?error=oauth")
	f.claims.Store(map[string]any{"sub": "2004", "nonce": "replayed"})
	fail(googleSignIn(t, env, f, "good-code", false), "/escuela?error=oauth")
	// Unknown provider.
	res = env.Do("GET", "/api/v1/auth/oauth/github/start", nil, "")
	if res.Status != 303 || res.Header.Get("Location") != "/escuela?error=oauth" {
		t.Fatalf("unknown provider %d %q", res.Status, res.Header.Get("Location"))
	}
}

func TestGoogleNewUserAndPhoneUserUntouched(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	f := &fakeGoogle{t: t}
	ts := httptest.NewServer(f)
	defer ts.Close()
	env.Auth.OAuth = map[string]auth.OAuthProvider{
		"google": &auth.Google{ClientID: "cid", ClientSecret: "csecret", AuthEndpoint: "https://accounts.example/auth", TokenEndpoint: ts.URL},
	}
	addr := newEmail()
	f.claims.Store(map[string]any{"sub": "3001-" + addr, "email": strings.ToUpper(addr), "email_verified": "true"})
	res := googleSignIn(t, env, f, "good-code", false)
	if res.Status != 303 || res.Header.Get("Location") != "/escuela" {
		t.Fatalf("callback %d %q", res.Status, res.Header.Get("Location"))
	}
	u, err := store.New(env.DB).GetUserByEmail(context.Background(), addr)
	if err != nil || !u.EmailVerifiedAt.Valid || u.PhoneE164.Valid {
		t.Fatalf("new user %+v (err %v)", u, err)
	}
	name, err := store.New(env.DB).GetUserIdentityName(context.Background(), u.ID)
	if err != nil || name.String != "Valentina Ruiz" {
		t.Fatalf("identity name %+v (err %v)", name, err)
	}
}

// verifiedEmailUser signs in once with the email link and returns the user id.
func verifiedEmailUser(t *testing.T, env *apitest.Env, addr string) uint64 {
	t.Helper()
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").Expect(t, 204)
	code, _ := lastEmailCode(t, env, addr)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").Expect(t, 200)
	u, err := store.New(env.DB).GetUserByEmail(context.Background(), addr)
	if err != nil || !u.EmailVerifiedAt.Valid {
		t.Fatalf("user %+v (err %v)", u, err)
	}
	return u.ID
}

// A new Google identity is linked or creates a user only when Google owns the mailbox (Gmail or a Workspace
// domain): another address on a Google account may have changed hands since Google verified it.
func TestGoogleLinkNeedsMailboxOwner(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	f := &fakeGoogle{t: t}
	ts := httptest.NewServer(f)
	defer ts.Close()
	env.Auth.OAuth = map[string]auth.OAuthProvider{
		"google": &auth.Google{ClientID: "cid", ClientSecret: "csecret", AuthEndpoint: "https://accounts.example/auth", TokenEndpoint: ts.URL},
	}
	signedInAs := func(res *apitest.Response, want uint64) {
		t.Helper()
		if res.Status != 303 || res.Header.Get("Location") != "/escuela" || res.Cookie(auth.CookieName) == nil {
			t.Fatalf("callback %d %q", res.Status, res.Header.Get("Location"))
		}
		var me api.Me
		env.Do("GET", "/api/v1/me", nil, res.Cookie(auth.CookieName).Value).Expect(t, 200).JSON(t, &me)
		if me.User.Id != int64(want) {
			t.Fatalf("signed in as %d, want %d", me.User.Id, want)
		}
	}

	q := store.New(env.DB)
	refused := func(sub, addr, what string) {
		t.Helper()
		f.claims.Store(map[string]any{"sub": sub, "email": addr, "hd": nil})
		res := googleSignIn(t, env, f, "good-code", false)
		if res.Status != 303 || res.Header.Get("Location") != "/escuela?error=oauth_email" || res.Cookie(auth.CookieName) != nil {
			t.Fatalf("%s: %d %q", what, res.Status, res.Header.Get("Location"))
		}
		if _, err := q.GetIdentity(context.Background(), store.GetIdentityParams{Provider: "google", ProviderUserID: sub}); err == nil {
			t.Fatalf("%s: identity linked without mailbox proof", what)
		}
	}

	// Custom domain without hd: refused for a verified account, a new user, and an unopened email-link request.
	addr := newEmail()
	id := verifiedEmailUser(t, env, addr)
	refused("4001-"+addr, addr, "verified account")

	fresh := newEmail()
	refused("4004-"+fresh, fresh, "new user")
	if _, err := q.GetUserByEmail(context.Background(), fresh); err == nil {
		t.Fatal("new user created without mailbox proof")
	}

	// The mailbox owner asked for a link; a former holder of the address tries Google before it is opened.
	pending := newEmail()
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": pending}, "").Expect(t, 204)
	refused("4005-"+pending, pending, "unopened email-link request")
	code, _ := lastEmailCode(t, env, pending)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").Expect(t, 200)
	if u, err := q.GetUserByEmail(context.Background(), pending); err != nil || u.ID == 0 {
		t.Fatalf("owner %+v (err %v)", u, err)
	}
	refused("4005-"+pending, pending, "after the owner opened the link")

	// Workspace account of that domain: linked.
	f.claims.Store(map[string]any{"sub": "4002-" + addr, "email": addr, "hd": "escuela-test.uy"})
	signedInAs(googleSignIn(t, env, f, "good-code", false), id)

	// Gmail: linked.
	gmail := fmt.Sprintf("profe%d@gmail.com", emailSeq.Add(1))
	gid := verifiedEmailUser(t, env, gmail)
	f.claims.Store(map[string]any{"sub": "4003-" + gmail, "email": gmail, "hd": nil})
	signedInAs(googleSignIn(t, env, f, "good-code", false), gid)
}

// Production without Resend or Turnstile starts with school email sign-in and registration off: the options say
// so and the endpoints answer 503, never taking a request without the captcha. Phone sign-in is unaffected.
func TestSchoolFeaturesOffInProduction(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	env.Auth.Config.Env = "production"
	ctx := context.Background()
	q := store.New(env.DB)
	options := func() api.AuthOptions {
		t.Helper()
		var o api.AuthOptions
		env.Do("GET", "/api/v1/auth/options", nil, "").Expect(t, 200).JSON(t, &o)
		return o
	}
	if o := options(); o.EmailLink || o.SchoolSignup || len(o.Providers) != 0 {
		t.Fatalf("options %+v", o)
	}
	addr := newEmail()
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").ExpectError(t, 503, "email_signin_unavailable")
	if msgs, err := q.ListEmailForAddress(ctx, addr); err != nil || len(msgs) != 0 {
		t.Fatalf("queued %d (err %v)", len(msgs), err)
	}

	// A verified school user (e.g. through Google) cannot register a school either.
	uid, err := q.UpsertUserByEmail(ctx, newEmail())
	if err != nil {
		t.Fatal(err)
	}
	if err := q.SetUserEmailVerified(ctx, store.SetUserEmailVerifiedParams{EmailVerifiedAt: sql.NullTime{Time: env.Clock.Now(), Valid: true}, ID: uint64(uid)}); err != nil {
		t.Fatal(err)
	}
	tok := env.Login(uint64(uid))
	env.Do("GET", "/api/v1/signup/slug?slug=club-sur", nil, tok).ExpectError(t, 503, "signup_unavailable")
	env.Do("POST", "/api/v1/signup/schools", map[string]any{"name": "Club Sur", "slug": "club-sur", "country": "UY", "accept_terms": true}, tok).
		ExpectError(t, 503, "signup_unavailable")

	// Resend without Turnstile: still off.
	env.Auth.Config.ResendAPIKey = "re_x"
	if o := options(); o.EmailLink || o.SchoolSignup {
		t.Fatalf("options without Turnstile %+v", o)
	}
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").ExpectError(t, 503, "email_signin_unavailable")

	// Both configured: on, with the captcha checked.
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		_ = json.NewEncoder(w).Encode(map[string]any{"success": r.PostForm.Get("response") == "good-token"})
	}))
	defer ts.Close()
	env.Auth.Captcha = &auth.Turnstile{Secret: "sekret", VerifyURL: ts.URL}
	if o := options(); !o.EmailLink || !o.SchoolSignup {
		t.Fatalf("options with both %+v", o)
	}
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr}, "").ExpectError(t, 400, "captcha_failed")
	env.Do("POST", "/api/v1/auth/email-link", map[string]any{"email": addr, "turnstile_token": "good-token"}, "").Expect(t, 204)

	// Students' and current admins' phone sign-in never depends on these settings.
	env.Auth.Config.ResendAPIKey = ""
	env.Auth.Captcha = nil
	nat, e164, _, _ := student(t, env)
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat, "locale": "es"}, "").Expect(t, 204)
	code, _ := lastCode(t, env.DB, e164)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").Expect(t, 200)
}
