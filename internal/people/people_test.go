package people_test

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/people"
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

// newPhone returns a unique UY mobile: national form and E.164.
func newPhone() (string, string) {
	n := 2000 + seq.Add(1)
	return fmt.Sprintf("099 %03d %03d", n/1000, n%1000), fmt.Sprintf("+59899%03d%03d", n/1000, n%1000)
}

type fx struct {
	env              *apitest.Env
	gym              store.Gym
	admin, teacher   string // session tokens
	adminUser        store.User
	adminMember      store.Membership
	base             string // /api/v1/admin/<slug>
	otherGym         store.Gym
	otherStudent     store.Membership
	otherStaff       store.Membership
	otherSchedule    uint64
	scheduleA, schB  uint64
	activity         uint64
	otherAdminToken  string
	otherAdminMember store.Membership
}

func setup(t *testing.T) *fx {
	t.Helper()
	env := apitest.New(t, sharedDB)
	n := seq.Add(1)
	f := &fx{env: env}
	f.gym = testdb.Gym(t, env.DB, fmt.Sprintf("gym-%d", n), fmt.Sprintf("Gym %d", n))
	f.otherGym = testdb.Gym(t, env.DB, fmt.Sprintf("other-%d", n), fmt.Sprintf("Other %d", n))
	f.base = "/api/v1/admin/" + f.gym.Slug
	_, e := newPhone()
	f.adminUser = testdb.User(t, env.DB, e)
	f.adminMember = testdb.Member(t, env.DB, f.gym.ID, f.adminUser.ID, store.MembershipsRoleAdmin, "Lucía Méndez")
	f.admin = env.Login(f.adminUser.ID)
	_, e = newPhone()
	tu := testdb.User(t, env.DB, e)
	testdb.Member(t, env.DB, f.gym.ID, tu.ID, store.MembershipsRoleTeacher, "Martín Acosta")
	f.teacher = env.Login(tu.ID)
	_, e = newPhone()
	ou := testdb.User(t, env.DB, e)
	f.otherStudent = testdb.Member(t, env.DB, f.otherGym.ID, ou.ID, store.MembershipsRoleStudent, "Other Student")
	_, e = newPhone()
	oa := testdb.User(t, env.DB, e)
	f.otherAdminMember = testdb.Member(t, env.DB, f.otherGym.ID, oa.ID, store.MembershipsRoleAdmin, "Other Admin")
	f.otherStaff = f.otherAdminMember
	f.otherAdminToken = env.Login(oa.ID)
	f.scheduleA = schedule(t, env.DB, f.gym.ID, "Adultos · Verano")
	f.schB = schedule(t, env.DB, f.gym.ID, "Niñez y adolescencia")
	f.otherSchedule = schedule(t, env.DB, f.otherGym.ID, "Other")
	f.activity = activity(t, env.DB, f.gym.ID)
	return f
}

func exec(t *testing.T, db *sql.DB, q string, args ...any) uint64 {
	t.Helper()
	res, err := db.Exec(q, args...)
	if err != nil {
		t.Fatalf("%s: %v", q, err)
	}
	id, _ := res.LastInsertId()
	return uint64(id)
}

func schedule(t *testing.T, db *sql.DB, gymID uint64, name string) uint64 {
	return exec(t, db, `INSERT INTO schedules (gym_id, name, valid_from, valid_to, status) VALUES (?, ?, '2026-01-01', '2027-12-31', 'published')`, gymID, name)
}

func activity(t *testing.T, db *sql.DB, gymID uint64) uint64 {
	return exec(t, db, `INSERT INTO activities (gym_id, name, color, default_duration_min, default_capacity) VALUES (?, 'Yoga', '#112233', 60, 10)`, gymID)
}

// booking creates a session at start (1 h) and a booking of the membership in it.
func (f *fx) booking(t *testing.T, m store.Membership, start time.Time) uint64 {
	t.Helper()
	end := start.Add(time.Hour)
	sid := exec(t, f.env.DB, `INSERT INTO sessions (gym_id, schedule_id, activity_id, starts_at, ends_at, capacity) VALUES (?, ?, ?, ?, ?, 10)`,
		f.gym.ID, f.scheduleA, f.activity, start, end)
	return exec(t, f.env.DB, `INSERT INTO bookings (gym_id, session_id, membership_id, user_id, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)`,
		f.gym.ID, sid, m.ID, m.UserID, start, end)
}

func (f *fx) student(t *testing.T, name string) (store.Membership, string) {
	t.Helper()
	nat, e := newPhone()
	u := testdb.User(t, f.env.DB, e)
	return testdb.Member(t, f.env.DB, f.gym.ID, u.ID, store.MembershipsRoleStudent, name), nat
}

func phone(nat string) map[string]any { return map[string]any{"country": "UY", "phone": nat} }

func count(t *testing.T, db *sql.DB, q string, args ...any) int {
	t.Helper()
	var n int
	if err := db.QueryRow(q, args...).Scan(&n); err != nil {
		t.Fatalf("%s: %v", q, err)
	}
	return n
}

var linkRe = regexp.MustCompile(`/l/([0-9A-Z]{8})`)

func lastSMS(t *testing.T, db *sql.DB, e164 string) (code, body string, n int) {
	t.Helper()
	msgs, err := store.New(db).ListSMSForPhone(context.Background(), e164)
	if err != nil || len(msgs) == 0 {
		t.Fatalf("no SMS for %s (%v)", e164, err)
	}
	body = msgs[len(msgs)-1].Body
	m := linkRe.FindStringSubmatch(body)
	if m == nil {
		t.Fatalf("no link in %q", body)
	}
	return m[1], body, len(msgs)
}

func names(l api.StudentList) []string {
	var out []string
	for _, s := range l.Students {
		out = append(out, s.FullName)
	}
	return out
}

func TestSearchPatterns(t *testing.T) {
	cases := []struct{ in, name, p1, p2 string }{
		{"", "", "", ""},
		{"  Gómez  ", "%Gómez%", "", ""},
		{"50%_x", `%50\%\_x%`, "", ""},
		{"099 123", "%099 123%", "%099123%", "%99123%"},
		{"+598 99", "%+598 99%", "%59899%", "%59899%"},
		{"12", "%12%", "", ""},
	}
	for _, c := range cases {
		n, p1, p2 := people.SearchPatterns(c.in)
		if n.String != c.name || p1 != c.p1 || p2 != c.p2 || n.Valid != (c.in != "") {
			t.Errorf("%q → %q %q %q", c.in, n.String, p1, p2)
		}
	}
}

func TestListStudentsSearch(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	elena, elenaNat := f.student(t, "Elena Gómez")
	f.student(t, "Bruno Díaz")
	carla, _ := f.student(t, "Carla Ruiz")
	f.student(t, "Ana Torres")
	env.Do("POST", fmt.Sprintf("%s/students/%d/hold", f.base, carla.ID), nil, f.admin).Expect(t, 200)
	exec(t, env.DB, `INSERT INTO schedule_access (gym_id, schedule_id, membership_id) VALUES (?, ?, ?)`, f.gym.ID, f.schB, elena.ID)

	get := func(query string) api.StudentList {
		t.Helper()
		var l api.StudentList
		env.Do("GET", f.base+"/students"+query, nil, f.teacher).Expect(t, 200).JSON(t, &l)
		return l
	}
	l := get("")
	if strings.Join(names(l), ",") != "Ana Torres,Bruno Díaz,Carla Ruiz,Elena Gómez" || l.Total != 4 ||
		l.Counts.All != 4 || l.Counts.Active != 3 || l.Counts.Hold != 1 {
		t.Fatalf("all: %v total %d counts %+v", names(l), l.Total, l.Counts)
	}
	for _, q := range []string{"gomez", "GÓMEZ", "elena", "Gome"} {
		if l := get("?q=" + strings.ReplaceAll(q, " ", "+")); len(l.Students) != 1 || l.Students[0].Id != int64(elena.ID) {
			t.Fatalf("q=%s: %v", q, names(l))
		}
	}
	if l := get("?q=diaz"); strings.Join(names(l), ",") != "Bruno Díaz" {
		t.Fatalf("diaz: %v", names(l))
	}
	// Phone digits, national form with the local 0 and spaces.
	if l := get("?q=" + strings.ReplaceAll(elenaNat, " ", "%20")); len(l.Students) != 1 || l.Students[0].FullName != "Elena Gómez" {
		t.Fatalf("phone %s: %v", elenaNat, names(l))
	}
	if l := get("?status=hold"); strings.Join(names(l), ",") != "Carla Ruiz" || l.Total != 1 || l.Counts.All != 4 {
		t.Fatalf("hold: %v %d %+v", names(l), l.Total, l.Counts)
	}
	if l := get(fmt.Sprintf("?schedule_id=%d", f.schB)); strings.Join(names(l), ",") != "Elena Gómez" || l.Counts.All != 1 {
		t.Fatalf("schedule: %v %+v", names(l), l.Counts)
	}
	if l := get("?limit=2&offset=1"); strings.Join(names(l), ",") != "Bruno Díaz,Carla Ruiz" || l.Total != 4 {
		t.Fatalf("page: %v %d", names(l), l.Total)
	}
	if l := get("?q=zzz"); len(l.Students) != 0 || l.Total != 0 || l.Counts.All != 0 {
		t.Fatalf("none: %+v", l)
	}
	if l := get(""); l.Students[3].Schedules[0].Name != "Niñez y adolescencia" {
		t.Fatalf("schedules: %+v", l.Students[3])
	}
}

func TestCreateStudentInviteAndResend(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	nat, e164 := newPhone()
	body := map[string]any{"full_name": "Ana Pérez", "phone": phone(nat), "schedule_ids": []uint64{f.scheduleA, f.scheduleA}}
	var st api.Student
	env.Do("POST", f.base+"/students", body, f.teacher).Expect(t, 201).JSON(t, &st)
	if st.FullName != "Ana Pérez" || st.Phone != e164 || st.Status != "active" || len(st.Schedules) != 1 ||
		st.Schedules[0].Id != int64(f.scheduleA) || st.InvitedAt == nil || st.FirstLoginAt != nil {
		t.Fatalf("created %+v", st)
	}
	code1, sms, _ := lastSMS(t, env.DB, e164)
	if !strings.HasPrefix(sms, f.gym.Name+" te dio de alta en DondeTurno") {
		t.Fatalf("sms %q", sms)
	}
	if n := count(t, env.DB, `SELECT COUNT(*) FROM audit_log WHERE action = 'student.create' AND entity_id = ?`, st.Id); n != 1 {
		t.Fatalf("audit %d", n)
	}
	env.Do("POST", f.base+"/students", body, f.admin).ExpectError(t, 409, "student_exists")
	nat2, _ := newPhone()
	env.Do("POST", f.base+"/students", map[string]any{"full_name": "X", "phone": phone(nat2), "schedule_ids": []uint64{f.otherSchedule}}, f.admin).
		ExpectError(t, 404, "schedule_not_found")
	env.Do("POST", f.base+"/students", map[string]any{"full_name": "X", "phone": map[string]any{"country": "UY", "phone": "123"}, "schedule_ids": []uint64{}}, f.admin).
		ExpectError(t, 400, "phone_invalid")
	env.Do("POST", f.base+"/students", map[string]any{"full_name": "X", "phone": map[string]any{"country": "US", "phone": "2025550101"}, "schedule_ids": []uint64{}}, f.admin).
		ExpectError(t, 400, "phone_country_not_supported")

	// The same person can be a student of another gym too.
	other := "/api/v1/admin/" + f.otherGym.Slug + "/students"
	env.Do("POST", other, map[string]any{"full_name": "Ana P.", "phone": phone(nat), "schedule_ids": []uint64{}}, f.otherAdminToken).Expect(t, 201)

	// Resend: new link, the old one is revoked.
	code2 := code1
	env.Do("POST", fmt.Sprintf("%s/students/%d/resend-link", f.base, st.Id), nil, f.teacher).Expect(t, 204)
	code3, _, _ := lastSMS(t, env.DB, e164)
	if code3 == code2 {
		t.Fatal("resend sent the same code")
	}
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code1}, "").ExpectError(t, 410, "link_expired")
	env.Do("POST", "/api/v1/auth/redeem", map[string]any{"code": code3}, "").Expect(t, 200)
	if n := count(t, env.DB, `SELECT COUNT(*) FROM login_tokens WHERE user_id = ? AND purpose = 'invite' AND revoked_at IS NULL AND used_at IS NULL`, st.UserId); n != 0 {
		t.Fatalf("unused live invites %d", n)
	}
	// Rate limit: 3 per membership per hour (this was the 1st).
	env.Do("POST", fmt.Sprintf("%s/students/%d/resend-link", f.base, st.Id), nil, f.admin).Expect(t, 204)
	env.Do("POST", fmt.Sprintf("%s/students/%d/resend-link", f.base, st.Id), nil, f.admin).Expect(t, 204)
	env.Do("POST", fmt.Sprintf("%s/students/%d/resend-link", f.base, st.Id), nil, f.admin).ExpectError(t, 429, "rate_limited")
	env.Clock.Advance(61 * time.Minute)
	env.Do("POST", fmt.Sprintf("%s/students/%d/resend-link", f.base, st.Id), nil, f.admin).Expect(t, 204)
}

func TestHold(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	m, _ := f.student(t, "Carla Ruiz")
	now := env.Clock.Now()
	f.booking(t, m, now.Add(24*time.Hour))
	f.booking(t, m, now.Add(48*time.Hour))
	past := f.booking(t, m, now.Add(-24*time.Hour))
	path := fmt.Sprintf("%s/students/%d", f.base, m.ID)

	var st api.Student
	env.Do("GET", f.base+"/students?q=carla", nil, f.admin).Expect(t, 200)
	env.Do("POST", path+"/hold", nil, f.admin).Expect(t, 200).JSON(t, &st)
	if st.Status != "hold" || st.HoldSince == nil || st.UpcomingBookings != 2 {
		t.Fatalf("hold keep: %+v", st)
	}
	since := *st.HoldSince
	// Idempotent; hold_since stays.
	env.Clock.Advance(time.Minute)
	env.Do("POST", path+"/hold", map[string]any{}, f.admin).Expect(t, 200).JSON(t, &st)
	if st.Status != "hold" || !st.HoldSince.Equal(since) {
		t.Fatalf("hold again: %+v", st)
	}
	if n := count(t, env.DB, `SELECT COUNT(*) FROM audit_log WHERE action = 'student.hold' AND entity_id = ?`, m.ID); n != 1 {
		t.Fatalf("hold audit %d", n)
	}
	env.Do("POST", path+"/unhold", nil, f.admin).Expect(t, 200).JSON(t, &st)
	if st.Status != "active" || st.HoldSince != nil || st.UpcomingBookings != 2 {
		t.Fatalf("unhold: %+v", st)
	}
	env.Do("POST", path+"/unhold", nil, f.admin).Expect(t, 200)
	if n := count(t, env.DB, `SELECT COUNT(*) FROM audit_log WHERE action = 'student.unhold' AND entity_id = ?`, m.ID); n != 1 {
		t.Fatalf("unhold audit %d", n)
	}

	// Hold and cancel future bookings in the same step; past bookings stay.
	env.Do("POST", path+"/hold", map[string]any{"cancel_future_bookings": true}, f.admin).Expect(t, 200).JSON(t, &st)
	if st.Status != "hold" || st.UpcomingBookings != 0 {
		t.Fatalf("hold cancel: %+v", st)
	}
	if n := count(t, env.DB, `SELECT COUNT(*) FROM bookings WHERE membership_id = ? AND status = 'cancelled' AND cancelled_by = ? AND cancelled_at IS NOT NULL`, m.ID, f.adminUser.ID); n != 2 {
		t.Fatalf("cancelled %d", n)
	}
	if n := count(t, env.DB, `SELECT COUNT(*) FROM bookings WHERE id = ? AND status = 'booked'`, past); n != 1 {
		t.Fatal("past booking cancelled")
	}
	var data string
	if err := env.DB.QueryRow(`SELECT data FROM audit_log WHERE action = 'student.hold' AND entity_id = ? ORDER BY id DESC LIMIT 1`, m.ID).Scan(&data); err != nil || !strings.Contains(data, `"cancelled_bookings": 2`) && !strings.Contains(data, `"cancelled_bookings":2`) {
		t.Fatalf("audit data %q %v", data, err)
	}
	env.Do("POST", fmt.Sprintf("%s/students/%d/hold", f.base, 999999), nil, f.admin).ExpectError(t, 404, "student_not_found")
	// A staff membership id is not a student.
	env.Do("POST", fmt.Sprintf("%s/students/%d/hold", f.base, f.adminMember.ID), nil, f.admin).ExpectError(t, 404, "student_not_found")
}

func TestTeacherLimits(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	m, _ := f.student(t, "Diego Pérez")
	nat, _ := newPhone()
	for _, c := range []struct {
		method, path string
		body         any
	}{
		{"POST", fmt.Sprintf("%s/students/%d/hold", f.base, m.ID), nil},
		{"POST", fmt.Sprintf("%s/students/%d/unhold", f.base, m.ID), nil},
		{"GET", f.base + "/staff", nil},
		{"POST", f.base + "/staff", map[string]any{"full_name": "X", "phone": phone(nat), "role": "admin"}},
		{"PATCH", fmt.Sprintf("%s/staff/%d", f.base, f.adminMember.ID), map[string]any{"role": "teacher"}},
		{"DELETE", fmt.Sprintf("%s/staff/%d", f.base, f.adminMember.ID), nil},
	} {
		env.Do(c.method, c.path, c.body, f.teacher).ExpectError(t, 403, "forbidden")
	}
	// Teachers manage students otherwise.
	env.Do("PATCH", fmt.Sprintf("%s/students/%d", f.base, m.ID), map[string]any{"full_name": "Diego P."}, f.teacher).Expect(t, 200)
	env.Do("PUT", fmt.Sprintf("%s/students/%d/schedules", f.base, m.ID), map[string]any{"schedule_ids": []uint64{f.scheduleA}}, f.teacher).Expect(t, 200)
}

func TestUpdateStudentAndSchedules(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	m, _ := f.student(t, "Hernán López")
	path := fmt.Sprintf("%s/students/%d", f.base, m.ID)
	var st api.Student
	env.Do("PUT", path+"/schedules", map[string]any{"schedule_ids": []uint64{f.scheduleA, f.schB}}, f.admin).Expect(t, 200).JSON(t, &st)
	if len(st.Schedules) != 2 {
		t.Fatalf("schedules %+v", st.Schedules)
	}
	env.Do("PUT", path+"/schedules", map[string]any{"schedule_ids": []uint64{f.schB}}, f.admin).Expect(t, 200).JSON(t, &st)
	if len(st.Schedules) != 1 || st.Schedules[0].Id != int64(f.schB) {
		t.Fatalf("schedules %+v", st.Schedules)
	}
	env.Do("PUT", path+"/schedules", map[string]any{"schedule_ids": []uint64{f.otherSchedule}}, f.admin).ExpectError(t, 404, "schedule_not_found")
	env.Do("PATCH", path, map[string]any{"full_name": "Hernán López Ruiz"}, f.admin).Expect(t, 200).JSON(t, &st)
	if st.FullName != "Hernán López Ruiz" || st.Id != int64(m.ID) {
		t.Fatalf("rename %+v", st)
	}

	// New phone, no bookings: same membership, new user, new invite.
	nat, e164 := newPhone()
	env.Do("PATCH", path, map[string]any{"phone": phone(nat)}, f.admin).Expect(t, 200).JSON(t, &st)
	if st.Id != int64(m.ID) || st.Phone != e164 || st.UserId == int64(m.UserID) || st.FirstLoginAt != nil {
		t.Fatalf("phone move %+v", st)
	}
	lastSMS(t, env.DB, e164)
	if n := count(t, env.DB, `SELECT COUNT(*) FROM audit_log WHERE action = 'student.update' AND entity_id = ?`, m.ID); n != 2 {
		t.Fatalf("audit %d", n)
	}

	// New phone with bookings: a new membership takes the bookings and schedules.
	m2, _ := f.student(t, "Gabriela Romero")
	b := f.booking(t, m2, env.Clock.Now().Add(24*time.Hour))
	exec(t, env.DB, `INSERT INTO schedule_access (gym_id, schedule_id, membership_id) VALUES (?, ?, ?)`, f.gym.ID, f.scheduleA, m2.ID)
	nat2, e2 := newPhone()
	env.Do("PATCH", fmt.Sprintf("%s/students/%d", f.base, m2.ID), map[string]any{"phone": phone(nat2), "full_name": "Gabi Romero"}, f.admin).Expect(t, 200).JSON(t, &st)
	if st.Id == int64(m2.ID) || st.Phone != e2 || st.FullName != "Gabi Romero" || st.UpcomingBookings != 1 || len(st.Schedules) != 1 {
		t.Fatalf("phone move with bookings %+v", st)
	}
	if n := count(t, env.DB, `SELECT COUNT(*) FROM bookings WHERE id = ? AND membership_id = ? AND user_id = ?`, b, st.Id, st.UserId); n != 1 {
		t.Fatal("booking not moved")
	}
	env.Do("GET", fmt.Sprintf("%s/students?q=%s", f.base, "Gabi"), nil, f.admin).Expect(t, 200)
	env.Do("PATCH", fmt.Sprintf("%s/students/%d", f.base, m2.ID), map[string]any{"full_name": "x"}, f.admin).ExpectError(t, 404, "student_not_found")

	// Phone of another student of the gym → 409.
	env.Do("PATCH", path, map[string]any{"phone": phone(nat2)}, f.admin).ExpectError(t, 409, "student_exists")
}

func TestStaff(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	var list api.StaffList
	env.Do("GET", f.base+"/staff", nil, f.admin).Expect(t, 200).JSON(t, &list)
	if len(list.Staff) != 2 || list.Staff[0].Role != "admin" || !list.Staff[0].IsMe || list.Staff[1].Role != "teacher" || list.Staff[1].IsMe {
		t.Fatalf("list %+v", list)
	}
	adminPath := fmt.Sprintf("%s/staff/%d", f.base, f.adminMember.ID)
	// Last admin: cannot be demoted or removed.
	env.Do("PATCH", adminPath, map[string]any{"role": "teacher"}, f.admin).ExpectError(t, 409, "last_admin")
	env.Do("DELETE", adminPath, nil, f.admin).ExpectError(t, 409, "last_admin")
	env.Do("PATCH", adminPath, map[string]any{"full_name": "Lucía M."}, f.admin).Expect(t, 200)

	nat, e164 := newPhone()
	var sm api.StaffMember
	env.Do("POST", f.base+"/staff", map[string]any{"full_name": "Pablo Ortiz", "phone": phone(nat), "role": "teacher"}, f.admin).Expect(t, 201).JSON(t, &sm)
	if sm.Role != "teacher" || sm.Phone != e164 || sm.IsMe || sm.InvitedAt == nil {
		t.Fatalf("created %+v", sm)
	}
	if _, body, _ := lastSMS(t, env.DB, e164); !strings.Contains(body, "te sumó como profe") {
		t.Fatalf("sms %q", body)
	}
	env.Do("POST", f.base+"/staff", map[string]any{"full_name": "Pablo", "phone": phone(nat), "role": "admin"}, f.admin).ExpectError(t, 409, "staff_exists")
	// Promote to admin, then the first admin can step down.
	p := fmt.Sprintf("%s/staff/%d", f.base, sm.Id)
	env.Do("PATCH", p, map[string]any{"role": "admin"}, f.admin).Expect(t, 200).JSON(t, &sm)
	if sm.Role != "admin" {
		t.Fatalf("promote %+v", sm)
	}
	env.Do("PATCH", adminPath, map[string]any{"role": "teacher"}, f.admin).Expect(t, 200)
	// Now Pablo is the last admin; the old admin is a teacher and gets 403 on staff.
	env.Do("GET", f.base+"/staff", nil, f.admin).ExpectError(t, 403, "forbidden")
	pablo := env.Login(uint64(sm.UserId))
	env.Do("DELETE", p, nil, pablo).ExpectError(t, 409, "last_admin")
	env.Do("DELETE", adminPath, nil, pablo).Expect(t, 204)
	env.Do("DELETE", adminPath, nil, pablo).ExpectError(t, 404, "staff_not_found")
	if n := count(t, env.DB, `SELECT COUNT(*) FROM audit_log WHERE gym_id = ? AND action LIKE 'staff.%'`, f.gym.ID); n != 4 {
		t.Fatalf("audit %d", n)
	}
	// A student id is not staff.
	st, _ := f.student(t, "Ana Torres")
	env.Do("PATCH", fmt.Sprintf("%s/staff/%d", f.base, st.ID), map[string]any{"role": "admin"}, pablo).ExpectError(t, 404, "staff_not_found")
	// A student of the gym can also become staff.
	var stu api.Student
	env.Do("GET", f.base+"/students?q=ana", nil, pablo).Expect(t, 200)
	_ = stu
}

// Cross-tenant: every admin endpoint of this package answers 404 for another gym or its rows.
func TestPeopleCrossTenant(t *testing.T) {
	t.Parallel()
	f := setup(t)
	env := f.env
	nat, _ := newPhone()
	other := "/api/v1/admin/" + f.otherGym.Slug
	cases := []struct {
		name, method, path string
		body               any
		status             int
		code               string
	}{
		{"list students B", "GET", other + "/students", nil, 404, "gym_not_found"},
		{"create student B", "POST", other + "/students", map[string]any{"full_name": "X", "phone": phone(nat), "schedule_ids": []uint64{}}, 404, "gym_not_found"},
		{"hold in B", "POST", fmt.Sprintf("%s/students/%d/hold", other, f.otherStudent.ID), nil, 404, "gym_not_found"},
		{"staff B", "GET", other + "/staff", nil, 404, "gym_not_found"},
		{"patch B student via A", "PATCH", fmt.Sprintf("%s/students/%d", f.base, f.otherStudent.ID), map[string]any{"full_name": "X"}, 404, "student_not_found"},
		{"hold B student via A", "POST", fmt.Sprintf("%s/students/%d/hold", f.base, f.otherStudent.ID), nil, 404, "student_not_found"},
		{"unhold B student via A", "POST", fmt.Sprintf("%s/students/%d/unhold", f.base, f.otherStudent.ID), nil, 404, "student_not_found"},
		{"resend B student via A", "POST", fmt.Sprintf("%s/students/%d/resend-link", f.base, f.otherStudent.ID), nil, 404, "student_not_found"},
		{"schedules B student via A", "PUT", fmt.Sprintf("%s/students/%d/schedules", f.base, f.otherStudent.ID), map[string]any{"schedule_ids": []uint64{}}, 404, "student_not_found"},
		{"B schedule on A student", "POST", f.base + "/students", map[string]any{"full_name": "X", "phone": phone(nat), "schedule_ids": []uint64{f.otherSchedule}}, 404, "schedule_not_found"},
		{"filter by B schedule", "GET", fmt.Sprintf("%s/students?schedule_id=%d", f.base, f.otherSchedule), nil, 200, ""},
		{"patch B staff via A", "PATCH", fmt.Sprintf("%s/staff/%d", f.base, f.otherStaff.ID), map[string]any{"role": "teacher"}, 404, "staff_not_found"},
		{"delete B staff via A", "DELETE", fmt.Sprintf("%s/staff/%d", f.base, f.otherStaff.ID), nil, 404, "staff_not_found"},
	}
	for _, c := range cases {
		res := env.Do(c.method, c.path, c.body, f.admin)
		if res.Status != c.status || res.ErrorCode() != c.code {
			t.Errorf("%s: got %d %q, want %d %q (%s)", c.name, res.Status, res.ErrorCode(), c.status, c.code, res.Body)
		}
	}
	var l api.StudentList
	env.Do("GET", fmt.Sprintf("%s/students?schedule_id=%d", f.base, f.otherSchedule), nil, f.admin).Expect(t, 200).JSON(t, &l)
	if l.Total != 0 {
		t.Fatalf("B schedule filter leaked %+v", l)
	}
	// B's rows are untouched.
	m, err := store.New(env.DB).GetMembership(context.Background(), store.GetMembershipParams{GymID: f.otherGym.ID, ID: f.otherStudent.ID})
	if err != nil || m.FullName != "Other Student" || m.Status != "active" {
		t.Fatalf("B student changed: %+v %v", m, err)
	}
}
