package auth_test

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

var sharedDB *sql.DB

func TestMain(m *testing.M) {
	db, cleanup, err := testdb.Open(context.Background())
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	sharedDB = db
	code := m.Run()
	cleanup()
	os.Exit(code)
}

var phoneSeq atomic.Int64

// newPhone returns a unique valid UY mobile: national form and E.164.
func newPhone() (string, string) {
	n := 1000 + phoneSeq.Add(1)
	nat := fmt.Sprintf("099 %03d %03d", n/1000, n%1000)
	return nat, fmt.Sprintf("+59899%03d%03d", n/1000, n%1000)
}

var gymSeq atomic.Int64

func newGym(t *testing.T, env *apitest.Env) store.Gym {
	n := gymSeq.Add(1)
	return testdb.Gym(t, env.DB, fmt.Sprintf("gym-%d", n), fmt.Sprintf("Gym %d", n))
}

var linkRe = regexp.MustCompile(`/l/([0-9A-Z]{8})`)

// lastCode reads the newest SMS to the phone and returns its link code and body.
func lastCode(t *testing.T, db *sql.DB, e164 string) (string, string) {
	t.Helper()
	msgs, err := store.New(db).ListSMSForPhone(context.Background(), e164)
	if err != nil || len(msgs) == 0 {
		t.Fatalf("no SMS for %s (err %v)", e164, err)
	}
	body := msgs[len(msgs)-1].Body
	m := linkRe.FindStringSubmatch(body)
	if m == nil {
		t.Fatalf("no link in %q", body)
	}
	return m[1], body
}

// student creates a gym member and returns phone forms and user.
func student(t *testing.T, env *apitest.Env) (string, string, store.User, store.Gym) {
	nat, e164 := newPhone()
	g := newGym(t, env)
	u := testdb.User(t, env.DB, e164)
	testdb.Member(t, env.DB, g.ID, u.ID, store.MembershipsRoleStudent, "Ana Pérez")
	return nat, e164, u, g
}

func TestLoginFlow(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	nat, e164, u, g := student(t, env)

	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat, "locale": "es"}, "").Expect(t, 204)
	code, body := lastCode(t, env.DB, e164)
	if !strings.HasPrefix(body, "Tu link para entrar a DondeTurno: http://localhost:8080/l/") {
		t.Fatalf("unexpected SMS text %q", body)
	}

	// Lowercase and with a dash: normalized.
	res := env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": strings.ToLower(code[:4]) + "-" + code[4:]}, "").Expect(t, 200)
	c := res.Cookie(auth.CookieName)
	if c == nil || c.Value == "" || !c.HttpOnly || c.Path != "/" || c.MaxAge < 179*24*3600 {
		t.Fatalf("bad cookie %+v", c)
	}
	var me api.Me
	res.JSON(t, &me)
	if me.User.Id != int64(u.ID) || me.User.Phone == nil || *me.User.Phone != e164 || me.User.Email != nil || me.User.EmailVerified || me.User.PhotoUrl != nil || me.User.Locale != "es" || me.User.IsPlatformOwner {
		t.Fatalf("bad me.user %+v", me.User)
	}
	if len(me.Memberships) != 1 || me.Memberships[0].Role != "student" || me.Memberships[0].Status != "active" ||
		me.Memberships[0].FullName != "Ana Pérez" || me.Memberships[0].Gym.Slug != g.Slug ||
		me.Memberships[0].Gym.Timezone != "America/Montevideo" || me.Memberships[0].Gym.Country != "UY" || me.Memberships[0].Gym.LogoUrl != nil {
		t.Fatalf("bad memberships %+v", me.Memberships)
	}
	// The agreed JSON shape: null photo_url and logo_url are present.
	for _, k := range []string{`"photo_url":null`, `"logo_url":null`, `"is_platform_owner":false`} {
		if !strings.Contains(string(res.Body), k) {
			t.Fatalf("missing %s in %s", k, res.Body)
		}
	}

	// Single use.
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").ExpectError(t, 410, "link_used")

	// Session works, last_login and first_login set.
	env.Do("GET", "/api/v1/me", nil, c.Value).Expect(t, 200)
	uu, _ := store.New(env.DB).GetUserByID(context.Background(), u.ID)
	if !uu.LastLoginAt.Valid {
		t.Fatal("last_login_at not set")
	}
	ms, _ := store.New(env.DB).ListUserGymMemberships(context.Background(), store.ListUserGymMembershipsParams{GymID: g.ID, UserID: u.ID})
	if !ms[0].FirstLoginAt.Valid {
		t.Fatal("first_login_at not set")
	}

	// PATCH /me locale.
	res = env.Do("PATCH", "/api/v1/me", map[string]any{"locale": "en"}, c.Value).Expect(t, 200)
	res.JSON(t, &me)
	if me.User.Locale != "en" {
		t.Fatalf("locale %s", me.User.Locale)
	}
	env.Do("PATCH", "/api/v1/me", map[string]any{"locale": "fr"}, c.Value).ExpectError(t, 400, "validation_failed")

	// Logout clears the cookie and the session.
	res = env.Do("POST", "/api/v1/auth/logout", nil, c.Value).Expect(t, 204)
	if lc := res.Cookie(auth.CookieName); lc == nil || lc.MaxAge >= 0 {
		t.Fatalf("logout cookie %+v", lc)
	}
	env.Do("GET", "/api/v1/me", nil, c.Value).ExpectError(t, 401, "unauthenticated")
	env.Do("POST", "/api/v1/auth/logout", nil, "").Expect(t, 204)
}

func TestRequestLinkErrors(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	rl := func(body map[string]any) *apitest.Response {
		return env.Do("POST", "/api/v1/auth/request-link", body, "")
	}
	rl(map[string]any{"country": "UY", "phone": "abc"}).ExpectError(t, 400, "phone_invalid")
	rl(map[string]any{"country": "UY", "phone": "2900 1234"}).ExpectError(t, 400, "phone_invalid") // landline
	rl(map[string]any{"country": "UY", "phone": "+1 415 555 2671"}).ExpectError(t, 400, "phone_country_not_supported")
	rl(map[string]any{"country": "US", "phone": "415 555 2671"}).ExpectError(t, 400, "phone_country_not_supported")
	rl(map[string]any{"country": "UY", "phone": "099 777 001"}).ExpectError(t, 404, "phone_not_found")

	// A user without memberships is unknown too; a platform owner without memberships is not.
	_, e164 := newPhone()
	u := testdb.User(t, env.DB, e164)
	rl(map[string]any{"country": "UY", "phone": e164}).ExpectError(t, 404, "phone_not_found")
	if err := store.New(env.DB).SetUserPlatformOwner(context.Background(), store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: u.ID}); err != nil {
		t.Fatal(err)
	}
	rl(map[string]any{"country": "UY", "phone": e164, "locale": "en"}).Expect(t, 204)
	_, body := lastCode(t, env.DB, e164)
	if !strings.HasPrefix(body, "Your DondeTurno sign-in link: ") {
		t.Fatalf("english text expected, got %q", body)
	}
	if uu, _ := store.New(env.DB).GetUserByID(context.Background(), u.ID); uu.Locale != "en" {
		t.Fatalf("request-link locale not saved: %s", uu.Locale)
	}
	// Without locale: the saved one.
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": e164}, "").Expect(t, 204)
	if _, body = lastCode(t, env.DB, e164); !strings.HasPrefix(body, "Your DondeTurno") {
		t.Fatalf("saved locale not used: %q", body)
	}
	// Body problems.
	env.Do("POST", "/api/v1/auth/request-link", []byte(`{"country":"UY"`), "").ExpectError(t, 400, "validation_failed")
	env.Do("POST", "/api/v1/auth/request-link", nil, "").ExpectError(t, 400, "validation_failed")
}

func TestRequestLinkRateLimits(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	nat, _, _, _ := student(t, env)
	for i := 0; i < 3; i++ {
		env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat}, "").Expect(t, 204)
	}
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat}, "").ExpectError(t, 429, "rate_limited")

	// Per IP: 10 per hour whatever the phone (4 used above).
	env.Auth.Limiter.Reset()
	for i := 0; i < 10; i++ {
		env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": fmt.Sprintf("099 777 1%02d", i)}, "").ExpectError(t, 404, "phone_not_found")
	}
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": "099 777 200"}, "").ExpectError(t, 429, "rate_limited")
	// Windows slide: an hour later it works again.
	env.Clock.Advance(time.Hour + time.Second)
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat}, "").Expect(t, 204)
}

func TestRedeemErrors(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	redeem := func(code string) *apitest.Response {
		return env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "")
	}
	redeem("short").ExpectError(t, 400, "code_invalid")
	redeem("UUUUUUUU").ExpectError(t, 400, "code_invalid") // U is not Crockford
	redeem("ZZZZZZZZ").ExpectError(t, 400, "code_invalid") // valid form, unknown

	// Expired login link (15 min).
	nat, e164, _, _ := student(t, env)
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat}, "").Expect(t, 204)
	code, _ := lastCode(t, env.DB, e164)
	env.Clock.Advance(auth.LoginTTL + time.Second)
	redeem(code).ExpectError(t, 410, "link_expired")

	// Rate limit: 10 per IP per 10 minutes.
	env.Auth.Limiter.Reset()
	for i := 0; i < 10; i++ {
		redeem("ZZZZZZZZ").ExpectError(t, 400, "code_invalid")
	}
	redeem("ZZZZZZZZ").ExpectError(t, 429, "rate_limited")
	env.Clock.Advance(auth.LimitRedeemPerIP.Window + time.Second)
	redeem("ZZZZZZZZ").ExpectError(t, 400, "code_invalid")
}

func TestInviteFlowAndResendRevokes(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	_, e164 := newPhone()
	g := newGym(t, env)
	u := testdb.User(t, env.DB, e164)
	m := testdb.Member(t, env.DB, g.ID, u.ID, store.MembershipsRoleStudent, "Bruno Díaz")
	ctx := context.Background()

	issue := func() string {
		var link string
		err := database.InTx(ctx, env.DB, func(_ *sql.Tx, q *store.Queries) error {
			var err error
			link, err = env.Auth.IssueInvite(ctx, q, auth.Invite{UserID: u.ID, Phone: e164, GymID: g.ID, GymName: g.Name, Role: "student"})
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		return linkRe.FindStringSubmatch(link)[1]
	}
	first := issue()
	_, body := lastCode(t, env.DB, e164)
	if body != g.Name+" te dio de alta en DondeTurno. Entrá para reservar tus clases: http://localhost:8080/l/"+first {
		t.Fatalf("invite text %q", body)
	}
	second := issue() // "Reenviar link" revokes the first
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": first}, "").ExpectError(t, 410, "link_expired")

	// Invites live 7 days.
	env.Clock.Advance(6 * 24 * time.Hour)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": second}, "").Expect(t, 200)
	got, _ := store.New(env.DB).GetMembership(ctx, store.GetMembershipParams{GymID: g.ID, ID: m.ID})
	if !got.FirstLoginAt.Valid {
		t.Fatal("first_login_at not set after invite redeem")
	}

	third := issue()
	env.Clock.Advance(auth.InviteTTL + time.Minute)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": third}, "").ExpectError(t, 410, "link_expired")
}

// An invite from one gym does not revoke a still-unused invite another gym sent to the same person.
func TestInviteRevokesOnlySameGym(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	_, e164 := newPhone()
	a, b := newGym(t, env), newGym(t, env)
	u := testdb.User(t, env.DB, e164)
	testdb.Member(t, env.DB, a.ID, u.ID, store.MembershipsRoleStudent, "Bruno Díaz")
	testdb.Member(t, env.DB, b.ID, u.ID, store.MembershipsRoleStudent, "Bruno Díaz")
	ctx := context.Background()
	issue := func(g store.Gym) string {
		t.Helper()
		var link string
		err := database.InTx(ctx, env.DB, func(_ *sql.Tx, q *store.Queries) error {
			var err error
			link, err = env.Auth.IssueInvite(ctx, q, auth.Invite{UserID: u.ID, Phone: e164, GymID: g.ID, GymName: g.Name, Role: "student"})
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		return linkRe.FindStringSubmatch(link)[1]
	}
	fromA := issue(a)
	issue(b)
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": fromA}, "").Expect(t, 200)
}

// Invites and resends for different people at the same time (admins adding students, "Reenviar link") must
// not deadlock each other: each revokes the user's unused invites and inserts a token and an SMS.
func TestConcurrentInvites(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	g := newGym(t, env)
	ctx := context.Background()
	const n = 12
	users := make([]store.User, n)
	for i := range users {
		_, e164 := newPhone()
		users[i] = testdb.User(t, env.DB, e164)
	}
	for round := 0; round < 3; round++ {
		var wg sync.WaitGroup
		errs := make([]error, n)
		for i := range users {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				errs[i] = database.InTx(ctx, env.DB, func(_ *sql.Tx, q *store.Queries) error {
					_, err := env.Auth.IssueInvite(ctx, q, auth.Invite{UserID: users[i].ID, Phone: users[i].PhoneE164.String, GymID: g.ID, GymName: g.Name, Role: "student"})
					return err
				})
			}(i)
		}
		wg.Wait()
		for i, err := range errs {
			if err != nil {
				t.Fatalf("round %d, invite %d: %v", round, i, err)
			}
		}
	}
	for _, u := range users {
		var live int
		if err := env.DB.QueryRow(`SELECT COUNT(*) FROM login_tokens WHERE user_id = ? AND purpose = 'invite' AND revoked_at IS NULL`, u.ID).Scan(&live); err != nil || live != 1 {
			t.Fatalf("user %d: %d live invites (%v)", u.ID, live, err)
		}
	}
}

func TestSessionSlidingExpiry(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	_, _, u, _ := student(t, env)
	tok := env.Login(u.ID)
	ctx := context.Background()
	q := store.New(env.DB)

	// Within the refresh interval: no new cookie.
	if c := env.Do("GET", "/api/v1/me", nil, tok).Expect(t, 200).Cookie(auth.CookieName); c != nil {
		t.Fatalf("unexpected cookie refresh %+v", c)
	}
	before, err := q.GetAuthSessionByHash(ctx, store.GetAuthSessionByHashParams{TokenHash: auth.HashSessionToken(tok), ExpiresAt: env.Clock.Now()})
	if err != nil {
		t.Fatal(err)
	}
	env.Clock.Advance(2 * time.Hour)
	c := env.Do("GET", "/api/v1/me", nil, tok).Expect(t, 200).Cookie(auth.CookieName)
	if c == nil || c.Value != tok {
		t.Fatalf("cookie not refreshed: %+v", c)
	}
	after, err := q.GetAuthSessionByHash(ctx, store.GetAuthSessionByHashParams{TokenHash: auth.HashSessionToken(tok), ExpiresAt: env.Clock.Now()})
	if err != nil {
		t.Fatal(err)
	}
	if !after.AuthSession.ExpiresAt.After(before.AuthSession.ExpiresAt) {
		t.Fatalf("expiry not pushed: %v → %v", before.AuthSession.ExpiresAt, after.AuthSession.ExpiresAt)
	}
	// Expired session → 401.
	env.Clock.Advance(auth.SessionTTL + time.Hour)
	env.Do("GET", "/api/v1/me", nil, tok).ExpectError(t, 401, "unauthenticated")
	env.Do("GET", "/api/v1/me", nil, "garbage").ExpectError(t, 401, "unauthenticated")
}

func TestTokensStoredAsHashes(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	nat, e164, _, _ := student(t, env)
	env.Do("POST", "/api/v1/auth/request-link", map[string]any{"country": "UY", "phone": nat}, "").Expect(t, 204)
	code, _ := lastCode(t, env.DB, e164)
	var n int
	if err := env.DB.QueryRow("SELECT COUNT(*) FROM login_tokens WHERE code_hash = ?", auth.HashCode(code)).Scan(&n); err != nil || n != 1 {
		t.Fatalf("hash lookup: n=%d err=%v", n, err)
	}
	res := env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").Expect(t, 200)
	tok := res.Cookie(auth.CookieName).Value
	if err := env.DB.QueryRow("SELECT COUNT(*) FROM auth_sessions WHERE token_hash = ?", auth.HashSessionToken(tok)).Scan(&n); err != nil || n != 1 {
		t.Fatalf("session hash lookup: n=%d err=%v", n, err)
	}
}

func TestCSRF(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	body := map[string]any{"country": "UY", "phone": "099 777 003"}
	env.Do("POST", "/api/v1/auth/request-link", body, "", "Origin", "https://evil.example").ExpectError(t, 403, "forbidden")
	env.Do("POST", "/api/v1/auth/request-link", body, "", "Sec-Fetch-Site", "cross-site").ExpectError(t, 403, "forbidden")
	env.Do("POST", "/api/v1/auth/request-link", body, "", "Origin", "http://localhost:8080").ExpectError(t, 404, "phone_not_found")
	env.Do("POST", "/api/v1/auth/request-link", body, "", "Origin", "http://localhost:5173").ExpectError(t, 404, "phone_not_found") // vite dev
	env.Do("POST", "/api/v1/auth/request-link", []byte(`{"country":"UY","phone":"099 777 003"}`), "", "Content-Type", "text/plain").
		ExpectError(t, 415, "unsupported_media_type")
	env.Do("POST", "/api/v1/auth/request-link", []byte(`country=UY`), "", "Content-Type", "application/x-www-form-urlencoded").
		ExpectError(t, 415, "unsupported_media_type")
	// Bodyless mutation without Content-Type is fine.
	env.Do("POST", "/api/v1/auth/logout", nil, "").Expect(t, 204)
}
