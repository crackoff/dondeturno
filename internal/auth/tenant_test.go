package auth_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/auth"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

type tenantFixture struct {
	env                           *apitest.Env
	gymA, gymB                    store.Gym
	adminA, teacherA, studentA    string // session tokens
	adminAStudentB, owner, nobody string
	adminAMember                  store.Membership
	studentAMember                store.Membership
	studentBMemberOfAdmin         store.Membership
}

func setupTenants(t *testing.T) *tenantFixture {
	env := apitest.New(t, sharedDB)
	f := &tenantFixture{env: env, gymA: newGym(t, env), gymB: newGym(t, env)}
	mk := func(roles ...func(u store.User)) string {
		_, e164 := newPhone()
		u := testdb.User(t, env.DB, e164)
		for _, r := range roles {
			r(u)
		}
		return env.Login(u.ID)
	}
	f.adminA = mk(func(u store.User) {
		f.adminAMember = testdb.Member(t, env.DB, f.gymA.ID, u.ID, store.MembershipsRoleAdmin, "Admin A")
	})
	f.teacherA = mk(func(u store.User) {
		testdb.Member(t, env.DB, f.gymA.ID, u.ID, store.MembershipsRoleTeacher, "Teacher A")
	})
	f.studentA = mk(func(u store.User) {
		f.studentAMember = testdb.Member(t, env.DB, f.gymA.ID, u.ID, store.MembershipsRoleStudent, "Student A")
	})
	// Staff in A and student in B at the same time.
	f.adminAStudentB = mk(
		func(u store.User) { testdb.Member(t, env.DB, f.gymA.ID, u.ID, store.MembershipsRoleAdmin, "Both") },
		func(u store.User) {
			f.studentBMemberOfAdmin = testdb.Member(t, env.DB, f.gymB.ID, u.ID, store.MembershipsRoleStudent, "Both")
		},
	)
	f.owner = mk(func(u store.User) {
		if err := store.New(env.DB).SetUserPlatformOwner(context.Background(), store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: u.ID}); err != nil {
			t.Fatal(err)
		}
	})
	f.nobody = mk()
	return f
}

func TestCrossTenantAccess(t *testing.T) {
	t.Parallel()
	f := setupTenants(t)
	env := f.env
	a, b := f.gymA.Slug, f.gymB.Slug
	cases := []struct {
		name, method, path, session string
		status                      int
		code                        string
	}{
		{"anon admin", "GET", "/api/v1/admin/" + a + "/activities", "", 401, "unauthenticated"},
		{"anon gym", "GET", "/api/v1/gyms/" + a + "/calendar", "", 401, "unauthenticated"},
		{"anon platform", "GET", "/api/v1/platform/gyms", "", 401, "unauthenticated"},
		{"anon me", "GET", "/api/v1/me", "", 401, "unauthenticated"},

		{"admin A → admin A", "GET", "/api/v1/admin/" + a + "/activities", f.adminA, 200, ""},
		{"admin A → admin B", "GET", "/api/v1/admin/" + b + "/activities", f.adminA, 404, "gym_not_found"},
		{"admin A → unknown gym", "GET", "/api/v1/admin/no-such-gym/activities", f.adminA, 404, "gym_not_found"},
		{"admin A → student calendar A (no student role)", "GET", "/api/v1/gyms/" + a + "/calendar", f.adminA, 404, "gym_not_found"},
		{"admin A → hold", "POST", fmt.Sprintf("/api/v1/admin/%s/students/%d/hold", a, f.studentAMember.ID), f.adminA, 501, "not_implemented"},
		{"admin A → staff", "GET", "/api/v1/admin/" + a + "/staff", f.adminA, 501, "not_implemented"},
		{"admin A → platform", "GET", "/api/v1/platform/gyms", f.adminA, 403, "forbidden"},

		{"teacher A → students", "GET", "/api/v1/admin/" + a + "/students", f.teacherA, 501, "not_implemented"},
		{"teacher A → hold", "POST", fmt.Sprintf("/api/v1/admin/%s/students/%d/hold", a, f.studentAMember.ID), f.teacherA, 403, "forbidden"},
		{"teacher A → unhold", "POST", fmt.Sprintf("/api/v1/admin/%s/students/%d/unhold", a, f.studentAMember.ID), f.teacherA, 403, "forbidden"},
		{"teacher A → staff list", "GET", "/api/v1/admin/" + a + "/staff", f.teacherA, 403, "forbidden"},
		{"teacher A → staff create", "POST", "/api/v1/admin/" + a + "/staff", f.teacherA, 403, "forbidden"},
		{"teacher A → staff delete", "DELETE", "/api/v1/admin/" + a + "/staff/1", f.teacherA, 403, "forbidden"},
		{"teacher A → resend link", "POST", fmt.Sprintf("/api/v1/admin/%s/students/%d/resend-link", a, f.studentAMember.ID), f.teacherA, 501, "not_implemented"},
		{"teacher A → admin B", "GET", "/api/v1/admin/" + b + "/students", f.teacherA, 404, "gym_not_found"},

		{"student A → calendar A", "GET", "/api/v1/gyms/" + a + "/calendar", f.studentA, 200, ""},
		{"student A → calendar B", "GET", "/api/v1/gyms/" + b + "/calendar", f.studentA, 404, "gym_not_found"},
		{"student A → admin A", "GET", "/api/v1/admin/" + a + "/students", f.studentA, 404, "gym_not_found"},
		{"student A → platform", "GET", "/api/v1/platform/gyms", f.studentA, 403, "forbidden"},

		{"admin A+student B → admin A", "GET", "/api/v1/admin/" + a + "/students", f.adminAStudentB, 501, "not_implemented"},
		{"admin A+student B → calendar B", "GET", "/api/v1/gyms/" + b + "/calendar", f.adminAStudentB, 200, ""},
		{"admin A+student B → admin B", "GET", "/api/v1/admin/" + b + "/students", f.adminAStudentB, 404, "gym_not_found"},
		{"admin A+student B → calendar A", "GET", "/api/v1/gyms/" + a + "/calendar", f.adminAStudentB, 404, "gym_not_found"},

		{"owner → platform", "GET", "/api/v1/platform/gyms", f.owner, 501, "not_implemented"},
		{"owner → admin A (no membership)", "GET", "/api/v1/admin/" + a + "/students", f.owner, 404, "gym_not_found"},
		{"nobody → me", "GET", "/api/v1/me", f.nobody, 200, ""},
		{"nobody → calendar A", "GET", "/api/v1/gyms/" + a + "/calendar", f.nobody, 404, "gym_not_found"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var body any
			if c.method == "POST" && c.path == "/api/v1/admin/"+a+"/staff" {
				body = map[string]any{"full_name": "X", "phone": map[string]any{"country": "UY", "phone": "099 111 222"}, "role": "teacher"}
			}
			res := env.Do(c.method, c.path, body, c.session)
			if res.Status != c.status || res.ErrorCode() != c.code {
				t.Fatalf("got %d %q, want %d %q (%s)", res.Status, res.ErrorCode(), c.status, c.code, res.Body)
			}
		})
	}
}

func TestSuspendedGym(t *testing.T) {
	t.Parallel()
	f := setupTenants(t)
	env := f.env
	if err := store.New(env.DB).SetGymStatus(context.Background(), store.SetGymStatusParams{Status: store.GymsStatusSuspended, ID: f.gymA.ID}); err != nil {
		t.Fatal(err)
	}
	env.Do("GET", "/api/v1/admin/"+f.gymA.Slug+"/students", nil, f.adminA).ExpectError(t, 403, "gym_suspended")
	env.Do("GET", "/api/v1/gyms/"+f.gymA.Slug+"/calendar", nil, f.studentA).ExpectError(t, 403, "gym_suspended")
	// Non-members still get 404 (no leak that the gym exists).
	env.Do("GET", "/api/v1/gyms/"+f.gymA.Slug+"/calendar", nil, f.nobody).ExpectError(t, 404, "gym_not_found")
	// Me still lists it so the SPA can show the "gym suspended" screen.
	var me api.Me
	env.Do("GET", "/api/v1/me", nil, f.studentA).Expect(t, 200).JSON(t, &me)
	if len(me.Memberships) != 1 || me.Memberships[0].Gym.Status != "suspended" {
		t.Fatalf("me %+v", me.Memberships)
	}
	// Other gym unaffected.
	env.Do("GET", "/api/v1/gyms/"+f.gymB.Slug+"/calendar", nil, f.adminAStudentB).Expect(t, 200)
}

// The middleware must put exactly the caller's gym and membership in the context.
func TestGymAccessInContext(t *testing.T) {
	t.Parallel()
	f := setupTenants(t)
	env := f.env
	type seen struct {
		GymID, MembershipID uint64
		Role                string
	}
	var got seen
	probe := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a := auth.GymFrom(r.Context())
		got = seen{a.GymID(), a.MembershipID(), string(a.Membership.Role)}
		w.WriteHeader(204)
	})
	writeErr := func(w http.ResponseWriter, r *http.Request, err error) {
		e, _ := json.Marshal(err.Error())
		http.Error(w, string(e), 418)
	}
	h := env.Auth.SessionMiddleware(writeErr)(env.Auth.AuthorizeMiddleware("/api/v1", writeErr)(probe))
	call := func(path, tok string) int {
		req := httptest.NewRequest("GET", path, nil)
		req.AddCookie(&http.Cookie{Name: auth.CookieName, Value: tok})
		req = req.WithContext(auth.WithRequestInfo(req.Context(), &auth.RequestInfo{}))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	if code := call("/api/v1/admin/"+f.gymA.Slug+"/students", f.adminA); code != 204 {
		t.Fatal(code)
	}
	if got != (seen{f.gymA.ID, f.adminAMember.ID, "admin"}) {
		t.Fatalf("admin context %+v", got)
	}
	if code := call("/api/v1/gyms/"+f.gymB.Slug+"/calendar", f.adminAStudentB); code != 204 {
		t.Fatal(code)
	}
	if got != (seen{f.gymB.ID, f.studentBMemberOfAdmin.ID, "student"}) {
		t.Fatalf("student context %+v", got)
	}
	// First access marks first_login_at of that membership.
	m, _ := store.New(env.DB).GetMembership(context.Background(), store.GetMembershipParams{GymID: f.gymB.ID, ID: f.studentBMemberOfAdmin.ID})
	if !m.FirstLoginAt.Valid {
		t.Fatal("first_login_at not set on first gym access")
	}
}
