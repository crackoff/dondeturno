package platform_test

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/platform"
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

var seq atomic.Int64

func newPhone() (string, string) {
	n := 3000 + seq.Add(1)
	return fmt.Sprintf("099 %03d %03d", n/1000, n%1000), fmt.Sprintf("+59899%03d%03d", n/1000, n%1000)
}

func owner(t *testing.T, env *apitest.Env) (string, store.User) {
	_, e := newPhone()
	u := testdb.User(t, env.DB, e)
	if err := store.New(env.DB).SetUserPlatformOwner(context.Background(), store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: u.ID}); err != nil {
		t.Fatal(err)
	}
	return env.Login(u.ID), u
}

func TestValidators(t *testing.T) {
	for _, tz := range []string{"America/Montevideo", "America/Argentina/Buenos_Aires", "America/Sao_Paulo", "UTC"} {
		if platform.ValidTimezone(tz) != nil {
			t.Errorf("%s rejected", tz)
		}
	}
	for _, tz := range []string{"", "Local", "Mars/Olympus", " UTC", "../etc/passwd"} {
		if platform.ValidTimezone(tz) == nil {
			t.Errorf("%q accepted", tz)
		}
	}
	if platform.ValidSlug("admin") == nil || platform.ValidSlug("fuerza-box") != nil {
		t.Error("slug check")
	}
}

func TestCreateGymWithFirstAdmin(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	tok, own := owner(t, env)
	n := seq.Add(1)
	slug := fmt.Sprintf("danza-norte-%d", n)
	nat, e164 := newPhone()
	body := map[string]any{"name": "Danza Norte", "slug": slug, "country": "UY", "timezone": "America/Montevideo",
		"color": "#f76b15", "admin": map[string]any{"phone": map[string]any{"country": "UY", "phone": nat}}}
	var g api.PlatformGym
	env.Do("POST", "/api/v1/platform/gyms", body, tok).Expect(t, 201).JSON(t, &g)
	if g.Slug != slug || g.Name != "Danza Norte" || g.Color != "#F76B15" || g.Status != "active" || g.StudentCount != 0 ||
		len(g.Admins) != 1 || g.Admins[0].Phone == nil || *g.Admins[0].Phone != e164 || g.Admins[0].Email != nil || g.Origin != "platform" || g.Admins[0].FullName != "" || g.Admins[0].FirstLoginAt != nil {
		t.Fatalf("created %+v", g)
	}
	msgs, err := store.New(env.DB).ListSMSForPhone(context.Background(), e164)
	if err != nil || len(msgs) != 1 || !strings.HasPrefix(msgs[0].Body, "Danza Norte te sumó como admin en DondeTurno") {
		t.Fatalf("sms %+v %v", msgs, err)
	}
	// The admin redeems the invite and can use the admin panel.
	code := msgs[0].Body[strings.Index(msgs[0].Body, "/l/")+3:][:8]
	var me api.Me
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code}, "").Expect(t, 200).JSON(t, &me)
	if len(me.Memberships) != 1 || me.Memberships[0].Role != "admin" || me.Memberships[0].Gym.Slug != slug {
		t.Fatalf("me %+v", me)
	}
	var audits int
	env.DB.QueryRow(`SELECT COUNT(*) FROM audit_log WHERE gym_id = ? AND action = 'gym.create' AND actor_user_id = ?`, g.Id, own.ID).Scan(&audits)
	if audits != 1 {
		t.Fatalf("audit %d", audits)
	}

	env.Do("POST", "/api/v1/platform/gyms", body, tok).ExpectError(t, 409, "slug_taken")
	bad := func(k string, v any, status int, code string) {
		b := map[string]any{}
		for kk, vv := range body {
			b[kk] = vv
		}
		b["slug"] = fmt.Sprintf("x-%d-%s", n, strings.ToLower(k))
		b[k] = v
		env.Do("POST", "/api/v1/platform/gyms", b, tok).ExpectError(t, status, code)
	}
	bad("timezone", "Mars/Olympus", 400, "timezone_invalid")
	bad("slug", "admin", 400, "slug_invalid")
	bad("slug", "Bad Slug", 400, "validation_failed")
	bad("admin", map[string]any{"phone": map[string]any{"country": "UY", "phone": "12"}}, 400, "phone_invalid")
	bad("country", "CL", 400, "phone_country_not_supported") // the validator maps every `country` enum error to this code

	// List and patch.
	var list api.PlatformGymList
	env.Do("GET", "/api/v1/platform/gyms", nil, tok).Expect(t, 200).JSON(t, &list)
	found := false
	for _, x := range list.Gyms {
		if x.Id == g.Id {
			found = len(x.Admins) == 1
		}
	}
	if !found {
		t.Fatalf("list %+v", list)
	}
	path := fmt.Sprintf("/api/v1/platform/gyms/%d", g.Id)
	env.Do("PATCH", path, map[string]any{"name": "Danza Norte Club", "country": "AR", "timezone": "America/Argentina/Buenos_Aires"}, tok).Expect(t, 200).JSON(t, &g)
	if g.Name != "Danza Norte Club" || g.Country != "AR" || g.Timezone != "America/Argentina/Buenos_Aires" || g.Slug != slug {
		t.Fatalf("patched %+v", g)
	}
	other := testdb.Gym(t, env.DB, fmt.Sprintf("taken-%d", n), "Taken")
	env.Do("PATCH", path, map[string]any{"slug": other.Slug}, tok).ExpectError(t, 409, "slug_taken")
	env.Do("PATCH", path, map[string]any{"timezone": "Nope/Nope"}, tok).ExpectError(t, 400, "timezone_invalid")
	env.Do("PATCH", "/api/v1/platform/gyms/99999999", map[string]any{"name": "x"}, tok).ExpectError(t, 404, "gym_not_found")
}

func TestSuspendResume(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	tok, _ := owner(t, env)
	n := seq.Add(1)
	g := testdb.Gym(t, env.DB, fmt.Sprintf("remo-%d", n), "Club de Remo")
	_, e := newPhone()
	au := testdb.User(t, env.DB, e)
	testdb.Member(t, env.DB, g.ID, au.ID, store.MembershipsRoleAdmin, "Tomás Vidal")
	_, e = newPhone()
	su := testdb.User(t, env.DB, e)
	testdb.Member(t, env.DB, g.ID, su.ID, store.MembershipsRoleStudent, "Ana")
	admin, student := env.Login(au.ID), env.Login(su.ID)
	env.Do("GET", "/api/v1/admin/"+g.Slug+"/students", nil, admin).Expect(t, 200)

	var pg api.PlatformGym
	path := fmt.Sprintf("/api/v1/platform/gyms/%d", g.ID)
	env.Do("POST", path+"/suspend", nil, tok).Expect(t, 200).JSON(t, &pg)
	if pg.Status != "suspended" || pg.StudentCount != 1 || len(pg.Admins) != 1 {
		t.Fatalf("suspended %+v", pg)
	}
	env.Do("POST", path+"/suspend", nil, tok).Expect(t, 200) // idempotent
	env.Do("GET", "/api/v1/admin/"+g.Slug+"/students", nil, admin).ExpectError(t, 403, "gym_suspended")
	env.Do("GET", "/api/v1/admin/"+g.Slug+"/staff", nil, admin).ExpectError(t, 403, "gym_suspended")
	env.Do("GET", "/api/v1/gyms/"+g.Slug+"/calendar", nil, student).ExpectError(t, 403, "gym_suspended")
	var me api.Me
	env.Do("GET", "/api/v1/me", nil, student).Expect(t, 200).JSON(t, &me)
	if me.Memberships[0].Gym.Status != "suspended" {
		t.Fatalf("me %+v", me)
	}
	var audits int
	env.DB.QueryRow(`SELECT COUNT(*) FROM audit_log WHERE gym_id = ? AND action = 'gym.suspend'`, g.ID).Scan(&audits)
	if audits != 1 {
		t.Fatalf("suspend audit %d", audits)
	}
	env.Do("POST", path+"/resume", nil, tok).Expect(t, 200).JSON(t, &pg)
	if pg.Status != "active" {
		t.Fatalf("resumed %+v", pg)
	}
	env.Do("GET", "/api/v1/admin/"+g.Slug+"/students", nil, admin).Expect(t, 200)
	env.Do("POST", "/api/v1/platform/gyms/99999999/suspend", nil, tok).ExpectError(t, 404, "gym_not_found")
	env.Do("POST", "/api/v1/platform/gyms/99999999/resume", nil, tok).ExpectError(t, 404, "gym_not_found")

	// Only the platform owner.
	env.Do("GET", "/api/v1/platform/gyms", nil, admin).ExpectError(t, 403, "forbidden")
	env.Do("POST", path+"/suspend", nil, admin).ExpectError(t, 403, "forbidden")
	env.Do("PATCH", path, map[string]any{"name": "x"}, student).ExpectError(t, 403, "forbidden")
	env.Do("GET", "/api/v1/platform/gyms", nil, "").ExpectError(t, 401, "unauthenticated")
}
