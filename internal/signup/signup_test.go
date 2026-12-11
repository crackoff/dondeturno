package signup_test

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
	"dondeturno/internal/signup"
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

// emailUser makes a user who signed in by email (verified or not) and returns a session.
func emailUser(t *testing.T, env *apitest.Env, verified bool) (string, store.User) {
	t.Helper()
	ctx := context.Background()
	q := store.New(env.DB)
	addr := fmt.Sprintf("dueña%d@escuela-test.uy", seq.Add(1))
	id, err := q.UpsertUserByEmail(ctx, addr)
	if err != nil {
		t.Fatal(err)
	}
	if verified {
		if err := q.SetUserEmailVerified(ctx, store.SetUserEmailVerifiedParams{EmailVerifiedAt: sql.NullTime{Time: env.Clock.Now(), Valid: true}, ID: uint64(id)}); err != nil {
			t.Fatal(err)
		}
	}
	u, err := q.GetUserByID(ctx, uint64(id))
	if err != nil {
		t.Fatal(err)
	}
	return env.Login(u.ID), u
}

func slugN(base string) string { return fmt.Sprintf("%s-%d", base, seq.Add(1)) }

func TestSlugify(t *testing.T) {
	for in, want := range map[string]string{
		"Yoga Malvín":           "yoga-malvin",
		"  Ñandú & Cía. ":       "nandu-cia",
		"Fuerza Box":            "fuerza-box",
		"---":                   "",
		"Estudio São João 2":    "estudio-sao-joao-2",
		strings.Repeat("a", 70): strings.Repeat("a", 50),
	} {
		if got := signup.Slugify(in); got != want {
			t.Errorf("Slugify(%q) = %q, want %q", in, got, want)
		}
	}
	for slug, ok := range map[string]bool{"yoga-malvin": true, "admin": false, "terminos": false, "a": true, "-x": false, "x-": false, "Yoga": false} {
		if signup.ValidSlug(slug) != ok {
			t.Errorf("ValidSlug(%q) != %v", slug, ok)
		}
	}
}

func TestCheckSlug(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	tok, _ := emailUser(t, env, true)
	taken := slugN("fuerzabox")
	testdb.Gym(t, env.DB, taken, "Fuerza Box")
	testdb.Gym(t, env.DB, taken+"-mvd", "Fuerza Box Montevideo")

	check := func(q string) api.SlugCheck {
		t.Helper()
		var c api.SlugCheck
		env.Do("GET", "/api/v1/signup/slug?"+q, nil, tok).Expect(t, 200).JSON(t, &c)
		return c
	}
	if c := check("slug=" + slugN("yoga-malvin")); c.Status != "available" || len(c.Suggestions) != 0 {
		t.Fatalf("free slug %+v", c)
	}
	c := check("slug=" + taken + "&name=Fuerza%20Box&country=UY")
	if c.Status != "taken" || len(c.Suggestions) == 0 || len(c.Suggestions) > 3 {
		t.Fatalf("taken slug %+v", c)
	}
	for _, s := range c.Suggestions {
		if s == taken || s == taken+"-mvd" || !signup.ValidSlug(s) {
			t.Fatalf("bad suggestion %q in %v", s, c.Suggestions)
		}
	}
	if c.Suggestions[0] != "fuerza-box" && c.Suggestions[0] != taken+"-uy" {
		t.Fatalf("first suggestion %v", c.Suggestions)
	}
	for _, bad := range []string{"admin", "terminos", "Mayus", "con%20espacio", "-guion"} {
		if c := check("slug=" + bad); c.Status != "invalid" {
			t.Fatalf("%s: %+v", bad, c)
		}
	}
	env.Do("GET", "/api/v1/signup/slug?slug=x", nil, "").ExpectError(t, 401, "unauthenticated")
}

func TestCreateSchool(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	tok, u := emailUser(t, env, true)
	slug := slugN("yoga-malvin")
	body := map[string]any{"name": " Yoga Malvín ", "slug": slug, "country": "AR", "timezone": "America/Argentina/Cordoba", "accept_terms": true}

	var me api.Me
	env.Do("POST", "/api/v1/signup/schools", body, tok).Expect(t, 201).JSON(t, &me)
	if len(me.Memberships) != 1 {
		t.Fatalf("memberships %+v", me.Memberships)
	}
	m := me.Memberships[0]
	if m.Role != "admin" || m.Status != "active" || m.Gym.Slug != slug || m.Gym.Name != "Yoga Malvín" || m.Gym.Country != "AR" ||
		m.Gym.Timezone != "America/Argentina/Cordoba" || m.Gym.Color != "#0A6E69" || m.Gym.Status != "active" {
		t.Fatalf("membership %+v", m)
	}
	ctx := context.Background()
	q := store.New(env.DB)
	g, err := q.GetGymBySlug(ctx, slug)
	if err != nil || g.Origin != store.GymsOriginSelf || !g.CreatedBy.Valid || uint64(g.CreatedBy.Int64) != u.ID {
		t.Fatalf("gym %+v (err %v)", g, err)
	}
	acc, err := q.ListLegalAcceptancesForUser(ctx, u.ID)
	if err != nil || len(acc) != 1 || acc[0].TermsVersion != signup.TermsVersion || acc[0].PrivacyVersion != signup.PrivacyVersion ||
		!acc[0].GymID.Valid || uint64(acc[0].GymID.Int64) != g.ID {
		t.Fatalf("acceptances %+v (err %v)", acc, err)
	}
	// The new admin's panel works right away.
	env.Do("GET", "/api/v1/admin/"+slug+"/activities", nil, tok).Expect(t, 200)

	// Same slug again: taken, with free alternatives.
	body["slug"] = slug
	res := env.Do("POST", "/api/v1/signup/schools", body, tok).ExpectError(t, 409, "slug_taken")
	var e api.Error
	res.JSON(t, &e)
	if e.Error.Details == nil || len((*e.Error.Details)["suggestions"].([]any)) == 0 {
		t.Fatalf("no suggestions: %s", res.Body)
	}

	// Default timezone of the country.
	body = map[string]any{"name": "Dos", "slug": slugN("dos"), "country": "UY", "accept_terms": true}
	env.Do("POST", "/api/v1/signup/schools", body, tok).Expect(t, 201).JSON(t, &me)
	for _, m := range me.Memberships {
		if m.Gym.Name == "Dos" && m.Gym.Timezone != "America/Montevideo" {
			t.Fatalf("default timezone %s", m.Gym.Timezone)
		}
	}
	// Third is allowed, the fourth is not.
	env.Do("POST", "/api/v1/signup/schools", map[string]any{"name": "Tres", "slug": slugN("tres"), "country": "UY", "accept_terms": true}, tok).Expect(t, 201)
	env.Do("POST", "/api/v1/signup/schools", map[string]any{"name": "Cuatro", "slug": slugN("cuatro"), "country": "UY", "accept_terms": true}, tok).
		ExpectError(t, 409, "school_limit")
}

func TestCreateSchoolRules(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	tok, _ := emailUser(t, env, true)
	post := func(tok string, body map[string]any) *apitest.Response {
		return env.Do("POST", "/api/v1/signup/schools", body, tok)
	}
	ok := func() map[string]any {
		return map[string]any{"name": "Escuela", "slug": slugN("escuela-x"), "country": "UY", "accept_terms": true}
	}
	b := ok()
	b["accept_terms"] = false
	post(tok, b).ExpectError(t, 400, "terms_required")
	b = ok()
	b["slug"] = "admin"
	post(tok, b).ExpectError(t, 400, "slug_invalid")
	b = ok()
	b["timezone"] = "America/Argentina/Cordoba" // not Uruguay's
	post(tok, b).ExpectError(t, 400, "timezone_invalid")
	b = ok()
	b["country"] = "BR"
	post(tok, b).ExpectError(t, 400, "validation_failed")

	// Unverified email (link not opened yet) and phone-only users cannot register.
	unverified, _ := emailUser(t, env, false)
	post(unverified, ok()).ExpectError(t, 403, "email_not_verified")
	pu := testdb.User(t, env.DB, fmt.Sprintf("+5989977%04d", seq.Add(1)))
	post(env.Login(pu.ID), ok()).ExpectError(t, 403, "email_not_verified")
	post("", ok()).ExpectError(t, 401, "unauthenticated")
}

func TestPlatformListShowsOrigin(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	tok, _ := emailUser(t, env, true)
	slug := slugN("autoregistro")
	env.Do("POST", "/api/v1/signup/schools", map[string]any{"name": "Auto", "slug": slug, "country": "UY", "accept_terms": true}, tok).Expect(t, 201)

	ou := testdb.User(t, env.DB, fmt.Sprintf("+5989966%04d", seq.Add(1)))
	if err := store.New(env.DB).SetUserPlatformOwner(context.Background(), store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: ou.ID}); err != nil {
		t.Fatal(err)
	}
	var list api.PlatformGymList
	env.Do("GET", "/api/v1/platform/gyms", nil, env.Login(ou.ID)).Expect(t, 200).JSON(t, &list)
	for _, g := range list.Gyms {
		if g.Slug == slug {
			if g.Origin != "self" || len(g.Admins) != 1 || g.Admins[0].Phone != nil || g.Admins[0].Email == nil {
				t.Fatalf("self gym %+v", g)
			}
			return
		}
	}
	t.Fatalf("gym %s not listed", slug)
}
