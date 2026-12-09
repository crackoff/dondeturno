package schedule_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/booking"
	"dondeturno/internal/schedule"
	"dondeturno/internal/schedule/schedtest"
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

func details(t *testing.T, r *apitest.Response, v any) {
	t.Helper()
	var e struct {
		Error struct {
			Details json.RawMessage `json:"details"`
		} `json:"error"`
	}
	r.JSON(t, &e)
	if err := json.Unmarshal(e.Error.Details, v); err != nil {
		t.Fatalf("details %s: %v", r.Body, err)
	}
}

func week(t *testing.T, g *schedtest.Gym, schID int64, day time.Time) api.ScheduleWeek {
	t.Helper()
	var w api.ScheduleWeek
	g.Env.Do("GET", g.A("/schedules/%d/week?start=%s", schID, schedtest.Date(day)), nil, g.AdminTok).Expect(t, 200).JSON(t, &w)
	return w
}

func findTemplateSession(t *testing.T, w api.ScheduleWeek, tplID int64) api.AdminSession {
	t.Helper()
	for _, s := range w.Sessions {
		if s.TemplateId != nil && *s.TemplateId == tplID {
			return s
		}
	}
	t.Fatalf("no session of template %d in week %s: %+v", tplID, schedtest.Date(w.Start.Time), w.Sessions)
	return api.AdminSession{}
}

func myBooking(t *testing.T, l []api.MyBooking, sessionID int64) api.MyBooking {
	t.Helper()
	for _, b := range l {
		if b.SessionId == sessionID {
			return b
		}
	}
	t.Fatalf("no booking for session %d in %+v", sessionID, l)
	return api.MyBooking{}
}

// Expansion across a DST change (America/New_York, 2027-03-14): wall time stays 08:00, UTC shifts; idempotent.
func TestExpandDST(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "America/New_York")
	now := time.Date(2027, 2, 22, 12, 0, 0, 0, time.UTC) // Monday 07:00 EST
	q := store.New(sharedDB)
	actID, _ := q.CreateActivity(ctx, store.CreateActivityParams{GymID: g.Gym.ID, Name: "Yoga", Color: "#46A758", DefaultDurationMin: 60, DefaultCapacity: 10})
	schID, _ := q.CreateSchedule(ctx, store.CreateScheduleParams{GymID: g.Gym.ID, Name: "Spring", ValidFrom: schedule.Day(2027, 1, 1), ValidTo: schedule.Day(2027, 6, 30)})
	mk := func(weekday int, start string) store.SessionTemplate {
		id, err := q.CreateTemplate(ctx, store.CreateTemplateParams{
			GymID: g.Gym.ID, ScheduleID: uint64(schID), ActivityID: uint64(actID), Weekday: uint8(weekday), StartLocal: start,
			DurationMin: 60, Capacity: 10, ValidFrom: schedule.Day(2027, 1, 1), ValidTo: schedule.Day(2027, 6, 30),
		})
		if err != nil {
			t.Fatal(err)
		}
		tpl, _ := q.GetTemplate(ctx, store.GetTemplateParams{GymID: g.Gym.ID, ID: uint64(id)})
		return tpl
	}
	monday := mk(1, "08:00:00")
	sunday := mk(7, "02:30:00") // 2027-03-14 02:30 does not exist
	expand := func(tpl store.SessionTemplate) int {
		var n int
		err := booking.InTx(ctx, sharedDB, func(q *store.Queries) error {
			sch, err := q.GetSchedule(ctx, store.GetScheduleParams{GymID: g.Gym.ID, ID: uint64(schID)})
			if err != nil {
				return err
			}
			n, err = schedule.Expand(ctx, q, tpl, sch, g.Loc, now)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := expand(monday); n != 8 { // Feb 22 … Apr 12 (8 weeks from today)
		t.Fatalf("created %d", n)
	}
	if n := expand(monday); n != 0 {
		t.Fatalf("second expansion created %d", n)
	}
	ss, _ := q.ListTemplateFutureSessions(ctx, store.ListTemplateFutureSessionsParams{GymID: g.Gym.ID, TemplateID: sql.NullInt64{Int64: int64(monday.ID), Valid: true}, StartsAt: now})
	if len(ss) != 8 {
		t.Fatalf("%d sessions", len(ss))
	}
	for _, s := range ss {
		local := s.StartsAt.In(g.Loc)
		wantUTC := 13
		if !s.StartsAt.Before(time.Date(2027, 3, 14, 7, 0, 0, 0, time.UTC)) {
			wantUTC = 12
		}
		if local.Hour() != 8 || local.Minute() != 0 || s.StartsAt.UTC().Hour() != wantUTC || s.EndsAt.Sub(s.StartsAt) != time.Hour {
			t.Fatalf("session %s (local %s)", s.StartsAt, local)
		}
		if schedule.DateOf(s.OccurrenceDate.Time) != schedule.DateOf(local) {
			t.Fatalf("occurrence_date %s vs %s", s.OccurrenceDate.Time, local)
		}
	}
	expand(sunday)
	ss, _ = q.ListTemplateFutureSessions(ctx, store.ListTemplateFutureSessionsParams{GymID: g.Gym.ID, TemplateID: sql.NullInt64{Int64: int64(sunday.ID), Valid: true}, StartsAt: now})
	found := false
	for _, s := range ss {
		if schedule.DateOf(s.OccurrenceDate.Time) == schedule.Day(2027, 3, 14) {
			found = true
			if s.StartsAt.Format(time.RFC3339) != "2027-03-14T07:30:00Z" {
				t.Fatalf("gap occurrence at %s", s.StartsAt)
			}
		}
	}
	if !found {
		t.Fatal("no occurrence on the DST day")
	}
}

// Weekly class: expansion, bookings move with time/weekday edits, capacity and overlap checks,
// overridden occurrences stay, delete with confirmation.
func TestTemplateLifecycle(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	sch := g.Schedule("Adultos", true)
	act := g.Activity("Kayak Surf", 120, 10)
	d := g.Today().AddDate(0, 0, 2)
	wd := schedule.ISOWeekday(d)

	var tpl api.SessionTemplate
	g.Env.Do("POST", g.A("/templates"), map[string]any{
		"schedule_id": sch.Id, "activity_id": act.Id, "weekday": wd, "start_local": "10:00", "duration_min": 120, "capacity": 2,
	}, g.AdminTok).Expect(t, 201).JSON(t, &tpl)
	if tpl.StartLocal != "10:00" || schedtest.Date(tpl.ValidFrom.Time) != schedtest.Date(sch.ValidFrom.Time) || tpl.Activity.Name != "Kayak Surf" {
		t.Fatalf("template %+v", tpl)
	}
	occ1 := findTemplateSession(t, week(t, g, sch.Id, d), tpl.Id)
	if occ1.StartLocal != "10:00" || occ1.EndLocal != "12:00" || schedtest.Date(occ1.LocalDate.Time) != schedtest.Date(d) || occ1.Template == nil || occ1.Template.Id != tpl.Id {
		t.Fatalf("occurrence %+v", occ1)
	}
	var n int
	_ = sharedDB.QueryRow("SELECT COUNT(*) FROM sessions WHERE template_id = ?", tpl.Id).Scan(&n)
	if n != 8 {
		t.Fatalf("expanded %d sessions, want 8", n)
	}

	a := g.NewStudent("Ana", sch.Id)
	b := g.NewStudent("Bruno", sch.Id)
	g.Book(a.Tok, occ1.Id).Expect(t, 201)
	g.Book(b.Tok, occ1.Id).Expect(t, 201)

	// Capacity below bookings.
	r := g.Env.Do("PATCH", g.A("/templates/%d", tpl.Id), map[string]any{"capacity": 1}, g.AdminTok).ExpectError(t, 409, "capacity_below_bookings")
	var cap struct {
		Sessions []api.CapacityConflict `json:"sessions"`
	}
	details(t, r, &cap)
	if len(cap.Sessions) != 1 || cap.Sessions[0].SessionId != occ1.Id || cap.Sessions[0].BookedCount != 2 {
		t.Fatalf("capacity conflict %+v", cap)
	}

	// Time change: the occurrence and its bookings move.
	g.Env.Do("PATCH", g.A("/templates/%d", tpl.Id), map[string]any{"start_local": "11:00"}, g.AdminTok).Expect(t, 200)
	mb := myBooking(t, g.MyBookings(a.Tok, false), occ1.Id)
	if !mb.StartsAt.Equal(occ1.StartsAt.Add(time.Hour)) || !mb.EndsAt.Equal(occ1.EndsAt.Add(time.Hour)) {
		t.Fatalf("booking not moved: %+v", mb)
	}

	// Weekday change: same week, next (or previous) day.
	newWd, shift := wd+1, 1
	if wd == 7 {
		newWd, shift = 6, -1
	}
	g.Env.Do("PATCH", g.A("/templates/%d", tpl.Id), map[string]any{"weekday": newWd}, g.AdminTok).Expect(t, 200)
	d2 := d.AddDate(0, 0, shift)
	moved := findTemplateSession(t, week(t, g, sch.Id, d2), tpl.Id)
	if moved.Id != occ1.Id || schedtest.Date(moved.LocalDate.Time) != schedtest.Date(d2) || moved.StartLocal != "11:00" || moved.BookedCount != 2 {
		t.Fatalf("moved occurrence %+v", moved)
	}
	mb = myBooking(t, g.MyBookings(b.Tok, false), occ1.Id)
	if !mb.StartsAt.Equal(moved.StartsAt) {
		t.Fatalf("booking %s, session %s", mb.StartsAt, moved.StartsAt)
	}

	// Overlap: Ana has another class 13:00–14:00 that day; making the weekly one 3 h long is rejected.
	other := g.OneTime(sch.Id, act.Id, 2+shift, "13:00", 60, 5)
	g.Book(a.Tok, other.Id).Expect(t, 201)
	r = g.Env.Do("PATCH", g.A("/templates/%d", tpl.Id), map[string]any{"duration_min": 180}, g.AdminTok).ExpectError(t, 409, "booking_overlap")
	var ov struct {
		Students []api.OverlapConflict `json:"students"`
	}
	details(t, r, &ov)
	if len(ov.Students) != 1 || ov.Students[0].MembershipId != int64(a.Membership.ID) || ov.Students[0].FullName != "Ana" || ov.Students[0].ConflictWith.SessionId != other.Id {
		t.Fatalf("overlap %+v", ov)
	}
	// Rolled back: nothing moved.
	if mb := myBooking(t, g.MyBookings(a.Tok, false), occ1.Id); !mb.EndsAt.Equal(moved.EndsAt) {
		t.Fatalf("rejected change leaked: %+v", mb)
	}

	// An occurrence edited on its own is not moved by later template edits.
	occ2 := findTemplateSession(t, week(t, g, sch.Id, d2.AddDate(0, 0, 7)), tpl.Id)
	var edited api.AdminSession
	g.Env.Do("PATCH", g.A("/sessions/%d", occ2.Id), map[string]any{"start_local": "15:00"}, g.AdminTok).Expect(t, 200).JSON(t, &edited)
	if !edited.Overridden || edited.StartLocal != "15:00" || edited.TemplateId == nil {
		t.Fatalf("edited occurrence %+v", edited)
	}
	g.Env.Do("PATCH", g.A("/templates/%d", tpl.Id), map[string]any{"start_local": "09:00"}, g.AdminTok).Expect(t, 200)
	if s := findTemplateSession(t, week(t, g, sch.Id, d2.AddDate(0, 0, 7)), tpl.Id); s.StartLocal != "15:00" {
		t.Fatalf("overridden occurrence moved to %s", s.StartLocal)
	}
	if s := findTemplateSession(t, week(t, g, sch.Id, d2), tpl.Id); s.StartLocal != "09:00" {
		t.Fatalf("occurrence at %s, want 09:00", s.StartLocal)
	}

	// Shrinking the template range removes booked occurrences only with confirm.
	r = g.Env.Do("PATCH", g.A("/templates/%d", tpl.Id), map[string]any{"valid_to": schedtest.Date(g.Today())}, g.AdminTok).ExpectError(t, 409, "confirmation_required")
	var fb struct {
		FutureBookings int `json:"future_bookings"`
	}
	details(t, r, &fb)
	if fb.FutureBookings != 2 {
		t.Fatalf("future_bookings %d", fb.FutureBookings)
	}

	// Delete: confirmation, then bookings cancelled; the booked occurrence stays as cancelled without template.
	r = g.Env.Do("DELETE", g.A("/templates/%d", tpl.Id), nil, g.AdminTok).ExpectError(t, 409, "confirmation_required")
	details(t, r, &fb)
	if fb.FutureBookings != 2 {
		t.Fatalf("future_bookings %d", fb.FutureBookings)
	}
	g.Env.Do("DELETE", g.A("/templates/%d?confirm=true", tpl.Id), nil, g.AdminTok).Expect(t, 204)
	all := g.MyBookings(a.Tok, true)
	if mb := myBooking(t, all, occ1.Id); mb.Status != "cancelled" || mb.SessionStatus != "cancelled" {
		t.Fatalf("after delete %+v", mb)
	}
	if mb := myBooking(t, all, other.Id); mb.Status != "booked" {
		t.Fatalf("unrelated booking touched %+v", mb)
	}
	_ = sharedDB.QueryRow("SELECT COUNT(*) FROM sessions WHERE template_id = ?", tpl.Id).Scan(&n)
	if n != 0 {
		t.Fatalf("%d sessions still reference the template", n)
	}
	g.Env.Do("DELETE", g.A("/templates/%d", tpl.Id), nil, g.AdminTok).ExpectError(t, 404, "template_not_found")
}

// Several weekdays at once: one template per day, in one transaction; weekday/weekdays validation.
func TestTemplateWeekdays(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	sch := g.Schedule("Adultos", true)
	act := g.Activity("Funcional", 60, 12)
	count := func() int {
		var n int
		_ = sharedDB.QueryRow("SELECT COUNT(*) FROM session_templates WHERE schedule_id = ?", sch.Id).Scan(&n)
		return n
	}
	body := func(extra map[string]any) map[string]any {
		b := map[string]any{"schedule_id": sch.Id, "activity_id": act.Id, "start_local": "18:30", "duration_min": 60, "capacity": 12}
		for k, v := range extra {
			b[k] = v
		}
		return b
	}

	for _, bad := range []map[string]any{
		{},
		{"weekday": 1, "weekdays": []int{3}},
		{"weekdays": []int{}},
		{"weekdays": []int{1, 1}},
		{"weekdays": []int{0, 3}},
		{"weekdays": []int{3, 8}},
		{"weekday": 9},
	} {
		g.Env.Do("POST", g.A("/templates"), body(bad), g.AdminTok).ExpectError(t, 400, "validation_failed")
	}
	// A failing request creates nothing (bad time on every day).
	g.Env.Do("POST", g.A("/templates"), map[string]any{
		"schedule_id": sch.Id, "activity_id": act.Id, "weekdays": []int{1, 3, 5}, "start_local": "25:00", "duration_min": 60, "capacity": 12,
	}, g.AdminTok).ExpectError(t, 400, "validation_failed")
	if n := count(); n != 0 {
		t.Fatalf("%d templates after rejected requests", n)
	}

	var tpl api.SessionTemplate
	g.Env.Do("POST", g.A("/templates"), body(map[string]any{"weekdays": []int{5, 1, 3}}), g.AdminTok).Expect(t, 201).JSON(t, &tpl)
	if tpl.Weekday != 1 || tpl.StartLocal != "18:30" || tpl.Capacity != 12 {
		t.Fatalf("first template %+v", tpl)
	}
	if n := count(); n != 3 {
		t.Fatalf("%d templates, want 3", n)
	}
	rows, err := sharedDB.Query("SELECT weekday FROM session_templates WHERE schedule_id = ? ORDER BY weekday", sch.Id)
	if err != nil {
		t.Fatal(err)
	}
	var days []int
	for rows.Next() {
		var d int
		if err := rows.Scan(&d); err != nil {
			t.Fatal(err)
		}
		days = append(days, d)
	}
	_ = rows.Close()
	if fmt.Sprint(days) != "[1 3 5]" {
		t.Fatalf("weekdays %v", days)
	}
	// Each day is expanded into its own weekly occurrences.
	w := week(t, g, sch.Id, g.Today().AddDate(0, 0, 7))
	seen := map[int]bool{}
	for _, s := range w.Sessions {
		if s.TemplateId != nil && s.StartLocal == "18:30" {
			seen[schedule.ISOWeekday(s.LocalDate.Time)] = true
		}
	}
	if len(seen) != 3 || !seen[1] || !seen[3] || !seen[5] {
		t.Fatalf("occurrences next week on %v", seen)
	}

	// A single weekday still works as before.
	g.Env.Do("POST", g.A("/templates"), body(map[string]any{"weekday": 2}), g.AdminTok).Expect(t, 201).JSON(t, &tpl)
	if tpl.Weekday != 2 || count() != 4 {
		t.Fatalf("single weekday %+v, %d templates", tpl, count())
	}
	// Archived activity: nothing created for any day.
	g.Env.Do("PATCH", g.A("/activities/%d", act.Id), map[string]any{"active": false}, g.AdminTok).Expect(t, 200)
	g.Env.Do("POST", g.A("/templates"), body(map[string]any{"weekdays": []int{6, 7}}), g.AdminTok).ExpectError(t, 409, "activity_archived")
	if n := count(); n != 4 {
		t.Fatalf("%d templates after archived activity", n)
	}
}

func TestSessionsCancelDeleteRoster(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	sch := g.Schedule("Adultos", true)
	act := g.Activity("SUP", 60, 8)
	s := g.OneTime(sch.Id, act.Id, 3, "10:00", 60, 4)
	if s.TemplateId != nil || s.Template != nil || s.StartLocal != "10:00" || s.Capacity != 4 {
		t.Fatalf("one-time %+v", s)
	}
	a := g.NewStudent("Ana", sch.Id)
	b := g.NewStudent("Bruno", sch.Id)
	g.Book(a.Tok, s.Id).Expect(t, 201)
	g.Book(b.Tok, s.Id).Expect(t, 201)

	var ro api.Roster
	g.Env.Do("GET", g.A("/sessions/%d/roster", s.Id), nil, g.AdminTok).Expect(t, 200).JSON(t, &ro)
	if len(ro.Students) != 2 || ro.Students[0].FullName != "Ana" || ro.Students[1].FullName != "Bruno" ||
		ro.Students[0].Phone != a.User.PhoneE164 || ro.Session.BookedCount != 2 {
		t.Fatalf("roster %+v", ro)
	}

	// Edits: capacity below bookings, out of range, ok.
	g.Env.Do("PATCH", g.A("/sessions/%d", s.Id), map[string]any{"capacity": 1}, g.AdminTok).ExpectError(t, 409, "capacity_below_bookings")
	g.Env.Do("PATCH", g.A("/sessions/%d", s.Id), map[string]any{"date": schedtest.Date(g.Today().AddDate(0, 0, 200))}, g.AdminTok).ExpectError(t, 400, "date_out_of_range")
	g.Env.Do("PATCH", g.A("/sessions/%d", s.Id), map[string]any{"date": schedtest.Date(g.Today().AddDate(0, 0, -1))}, g.AdminTok).ExpectError(t, 400, "date_out_of_range")
	var up api.AdminSession
	g.Env.Do("PATCH", g.A("/sessions/%d", s.Id), map[string]any{"start_local": "11:30", "capacity": 2}, g.AdminTok).Expect(t, 200).JSON(t, &up)
	if up.StartLocal != "11:30" || up.EndLocal != "12:30" || up.Overridden || up.Capacity != 2 {
		t.Fatalf("updated %+v", up)
	}
	if mb := myBooking(t, g.MyBookings(a.Tok, false), s.Id); !mb.StartsAt.Equal(up.StartsAt) {
		t.Fatalf("booking not moved %+v", mb)
	}

	// Cancel: bookings cancelled in the same transaction, audit logged.
	var c api.AdminSession
	g.Env.Do("POST", g.A("/sessions/%d/cancel", s.Id), map[string]any{"reason": "Mal tiempo"}, g.AdminTok).Expect(t, 200).JSON(t, &c)
	if c.Status != "cancelled" || c.CancelReason == nil || *c.CancelReason != "Mal tiempo" || c.BookedCount != 0 {
		t.Fatalf("cancelled %+v", c)
	}
	g.Env.Do("POST", g.A("/sessions/%d/cancel", s.Id), nil, g.AdminTok).ExpectError(t, 409, "session_already_cancelled")
	g.Env.Do("GET", g.A("/sessions/%d/roster", s.Id), nil, g.AdminTok).Expect(t, 200).JSON(t, &ro)
	if len(ro.Students) != 0 {
		t.Fatalf("roster after cancel %+v", ro.Students)
	}
	var audits int
	_ = sharedDB.QueryRow("SELECT COUNT(*) FROM audit_log WHERE gym_id = ? AND action = 'session.cancel' AND entity_id = ? AND actor_user_id = ?", g.Gym.ID, s.Id, g.Admin.ID).Scan(&audits)
	if audits != 1 {
		t.Fatalf("audit rows %d", audits)
	}

	// Delete a one-time class: confirmation with bookings; kept as cancelled because of its history.
	s2 := g.OneTime(sch.Id, act.Id, 4, "10:00", 60, 4)
	g.Book(a.Tok, s2.Id).Expect(t, 201)
	g.Env.Do("DELETE", g.A("/sessions/%d", s2.Id), nil, g.AdminTok).ExpectError(t, 409, "confirmation_required")
	g.Env.Do("DELETE", g.A("/sessions/%d?confirm=true", s2.Id), nil, g.AdminTok).Expect(t, 204)
	if mb := myBooking(t, g.MyBookings(a.Tok, true), s2.Id); mb.Status != "cancelled" || mb.SessionStatus != "cancelled" {
		t.Fatalf("after delete %+v", mb)
	}
	// Without bookings it is really deleted.
	s3 := g.OneTime(sch.Id, act.Id, 5, "10:00", 60, 4)
	g.Env.Do("DELETE", g.A("/sessions/%d", s3.Id), nil, g.AdminTok).Expect(t, 204)
	g.Env.Do("GET", g.A("/sessions/%d/roster", s3.Id), nil, g.AdminTok).ExpectError(t, 404, "session_not_found")

	// Weekly occurrences cannot be deleted, only cancelled.
	var tpl api.SessionTemplate
	g.Env.Do("POST", g.A("/templates"), map[string]any{"schedule_id": sch.Id, "activity_id": act.Id, "weekday": 3, "start_local": "18:00", "duration_min": 60, "capacity": 5}, g.AdminTok).
		Expect(t, 201).JSON(t, &tpl)
	occ := findTemplateSession(t, week(t, g, sch.Id, g.Today().AddDate(0, 0, 7)), tpl.Id)
	g.Env.Do("DELETE", g.A("/sessions/%d", occ.Id), nil, g.AdminTok).ExpectError(t, 409, "session_is_recurring")
	g.Env.Do("POST", g.A("/sessions/%d/cancel", occ.Id), nil, g.AdminTok).Expect(t, 200)

	// Creating outside the range / in the past.
	g.Env.Do("POST", g.A("/sessions"), map[string]any{"schedule_id": sch.Id, "activity_id": act.Id, "date": schedtest.Date(g.Today().AddDate(0, 0, 300)), "start_local": "10:00", "duration_min": 60, "capacity": 4}, g.AdminTok).
		ExpectError(t, 400, "date_out_of_range")
	g.Env.Do("POST", g.A("/sessions"), map[string]any{"schedule_id": sch.Id, "activity_id": act.Id, "date": schedtest.Date(g.Today().AddDate(0, 0, -2)), "start_local": "10:00", "duration_min": 60, "capacity": 4}, g.AdminTok).
		ExpectError(t, 400, "date_out_of_range")

	// Started session: no edits.
	g.Env.Clock.Advance(up.StartsAt.Sub(g.Env.Clock.Now()) + time.Minute)
	tok := g.Env.Login(g.Admin.ID)
	s4 := s // cancelled one is past now as well
	g.Env.Do("PATCH", g.A("/sessions/%d", s4.Id), map[string]any{"capacity": 3}, tok).ExpectError(t, 409, "session_started")
}

func TestActivities(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	sch := g.Schedule("Adultos · Verano", true)
	laser := g.Activity("Láser", 120, 6)
	unused := g.Activity("Pampero", 90, 6)

	var tpl api.SessionTemplate
	g.Env.Do("POST", g.A("/templates"), map[string]any{"schedule_id": sch.Id, "activity_id": laser.Id, "weekday": 6, "start_local": "11:00", "duration_min": 120, "capacity": 6}, g.AdminTok).
		Expect(t, 201).JSON(t, &tpl)

	var list api.ActivityList
	g.Env.Do("GET", g.A("/activities?q=laser"), nil, g.AdminTok).Expect(t, 200).JSON(t, &list)
	if len(list.Activities) != 1 || list.Activities[0].Id != laser.Id || len(list.Activities[0].UsedIn) != 1 || list.Activities[0].UsedIn[0].Name != "Adultos · Verano" {
		t.Fatalf("search %+v", list)
	}
	g.Env.Do("GET", g.A("/activities?q=%%25"), nil, g.AdminTok).Expect(t, 200).JSON(t, &list)
	if len(list.Activities) != 0 {
		t.Fatalf("%% matched %+v", list)
	}

	var upd api.Activity
	g.Env.Do("PATCH", g.A("/activities/%d", unused.Id), map[string]any{"color": "#f76b15", "default_capacity": 7}, g.AdminTok).Expect(t, 200).JSON(t, &upd)
	if upd.Color != "#F76B15" || upd.DefaultCapacity != 7 || upd.Name != "Pampero" || len(upd.UsedIn) != 0 {
		t.Fatalf("update %+v", upd)
	}

	// Archived activities cannot be used in new classes.
	g.Env.Do("PATCH", g.A("/activities/%d", unused.Id), map[string]any{"active": false}, g.AdminTok).Expect(t, 200)
	g.Env.Do("POST", g.A("/templates"), map[string]any{"schedule_id": sch.Id, "activity_id": unused.Id, "weekday": 1, "start_local": "11:00", "duration_min": 60, "capacity": 6}, g.AdminTok).
		ExpectError(t, 409, "activity_archived")
	g.Env.Do("GET", g.A("/activities?active=true"), nil, g.AdminTok).Expect(t, 200).JSON(t, &list)
	if len(list.Activities) != 1 {
		t.Fatalf("active filter %+v", list)
	}

	// Delete with a booked future class: confirmation, then archived (its booked class stays as cancelled).
	occ := findTemplateSession(t, week(t, g, sch.Id, g.Today().AddDate(0, 0, 7)), tpl.Id)
	st := g.NewStudent("Ana", sch.Id)
	g.Book(st.Tok, occ.Id).Expect(t, 201)
	g.Env.Do("DELETE", g.A("/activities/%d", laser.Id), nil, g.AdminTok).ExpectError(t, 409, "confirmation_required")
	g.Env.Do("DELETE", g.A("/activities/%d?confirm=true", laser.Id), nil, g.AdminTok).Expect(t, 204)
	var after api.Activity
	g.Env.Do("PATCH", g.A("/activities/%d", laser.Id), map[string]any{"name": "Láser"}, g.AdminTok).Expect(t, 200).JSON(t, &after)
	if after.Active || len(after.UsedIn) != 0 {
		t.Fatalf("archived activity %+v", after)
	}
	if mb := myBooking(t, g.MyBookings(st.Tok, true), occ.Id); mb.Status != "cancelled" {
		t.Fatalf("booking %+v", mb)
	}
	var sl api.ScheduleList
	g.Env.Do("GET", g.A("/schedules"), nil, g.AdminTok).Expect(t, 200).JSON(t, &sl)
	if sl.Schedules[0].ClassCount != 0 {
		t.Fatalf("class_count %d after template removal", sl.Schedules[0].ClassCount)
	}

	// Without any class it is deleted.
	g.Env.Do("DELETE", g.A("/activities/%d", unused.Id), nil, g.AdminTok).Expect(t, 204)
	g.Env.Do("PATCH", g.A("/activities/%d", unused.Id), map[string]any{"name": "x"}, g.AdminTok).ExpectError(t, 404, "activity_not_found")
}

func TestSchedules(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	today := g.Today()
	g.Env.Do("POST", g.A("/schedules"), map[string]any{"name": "X", "valid_from": schedtest.Date(today), "valid_to": schedtest.Date(today.AddDate(0, 0, -1))}, g.AdminTok).
		ExpectError(t, 400, "date_range_invalid")

	sch := g.Schedule("Adultos", false)
	if sch.Status != "draft" || sch.PublishedAt != nil {
		t.Fatalf("new schedule %+v", sch)
	}
	act := g.Activity("SUP", 60, 8)
	var tpl api.SessionTemplate
	d := today.AddDate(0, 0, 10)
	g.Env.Do("POST", g.A("/templates"), map[string]any{"schedule_id": sch.Id, "activity_id": act.Id, "weekday": schedule.ISOWeekday(d), "start_local": "09:00", "duration_min": 60, "capacity": 8}, g.AdminTok).
		Expect(t, 201).JSON(t, &tpl)
	g.OneTime(sch.Id, act.Id, 2, "20:00", 60, 8)
	st := g.NewStudent("Ana", sch.Id)

	var pub, pub2 api.Schedule
	g.Env.Do("POST", g.A("/schedules/%d/publish", sch.Id), nil, g.AdminTok).Expect(t, 200).JSON(t, &pub)
	g.Env.Do("POST", g.A("/schedules/%d/publish", sch.Id), nil, g.AdminTok).Expect(t, 200).JSON(t, &pub2)
	if pub.Status != "published" || pub.PublishedAt == nil || !pub2.PublishedAt.Equal(*pub.PublishedAt) || pub.ClassCount != 2 || pub.StudentCount != 1 {
		t.Fatalf("publish %+v / %+v", pub, pub2)
	}

	w := week(t, g, sch.Id, d)
	if w.Timezone != "America/Montevideo" || schedule.ISOWeekday(w.Start.Time) != 1 || w.End.Time.Sub(w.Start.Time) != 6*24*time.Hour {
		t.Fatalf("week header %+v", w)
	}
	occ := findTemplateSession(t, w, tpl.Id)
	g.Book(st.Tok, occ.Id).Expect(t, 201)

	// Shrinking the range past the booked class needs confirmation.
	shrink := map[string]any{"valid_to": schedtest.Date(today.AddDate(0, 0, 5))}
	g.Env.Do("PATCH", g.A("/schedules/%d", sch.Id), shrink, g.AdminTok).ExpectError(t, 409, "confirmation_required")
	var upd api.Schedule
	g.Env.Do("PATCH", g.A("/schedules/%d?confirm=true", sch.Id), shrink, g.AdminTok).Expect(t, 200).JSON(t, &upd)
	if schedtest.Date(upd.ValidTo.Time) != schedtest.Date(today.AddDate(0, 0, 5)) {
		t.Fatalf("updated %+v", upd)
	}
	if mb := myBooking(t, g.MyBookings(st.Tok, true), occ.Id); mb.Status != "cancelled" {
		t.Fatalf("booking after shrink %+v", mb)
	}
	var later int
	_ = sharedDB.QueryRow("SELECT COUNT(*) FROM sessions WHERE schedule_id = ? AND status = 'scheduled' AND starts_at > ?", sch.Id, time.Now().AddDate(0, 0, 7)).Scan(&later)
	if later != 0 {
		t.Fatalf("%d scheduled sessions beyond the range", later)
	}
	// Extending re-expands.
	g.Env.Do("PATCH", g.A("/schedules/%d", sch.Id), map[string]any{"valid_to": schedtest.Date(today.AddDate(0, 0, 60)), "name": "Adultos 2"}, g.AdminTok).Expect(t, 200).JSON(t, &upd)
	_ = sharedDB.QueryRow("SELECT COUNT(*) FROM sessions WHERE schedule_id = ? AND status = 'scheduled' AND template_id IS NOT NULL", sch.Id).Scan(&later)
	if upd.Name != "Adultos 2" || later < 6 {
		t.Fatalf("after extend: %+v, %d sessions", upd, later)
	}

	// Delete: confirmation with future bookings, then everything goes.
	occ2 := findTemplateSession(t, week(t, g, sch.Id, d.AddDate(0, 0, 14)), tpl.Id)
	g.Book(st.Tok, occ2.Id).Expect(t, 201)
	g.Env.Do("DELETE", g.A("/schedules/%d", sch.Id), nil, g.AdminTok).ExpectError(t, 409, "confirmation_required")
	g.Env.Do("DELETE", g.A("/schedules/%d?confirm=true", sch.Id), nil, g.AdminTok).Expect(t, 204)
	g.Env.Do("GET", g.A("/schedules/%d/week", sch.Id), nil, g.AdminTok).ExpectError(t, 404, "schedule_not_found")
	if l := g.MyBookings(st.Tok, true); len(l) != 0 {
		t.Fatalf("bookings left %+v", l)
	}
}

// The daily job extends the window once the gym-local day moved and it is 03:00 or later there.
func TestExpandDueJob(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	sch := g.Schedule("Adultos", false)
	act := g.Activity("SUP", 60, 8)
	var tpl api.SessionTemplate
	g.Env.Do("POST", g.A("/templates"), map[string]any{"schedule_id": sch.Id, "activity_id": act.Id, "weekday": 1, "start_local": "09:00", "duration_min": 60, "capacity": 8}, g.AdminTok).
		Expect(t, 201).JSON(t, &tpl)
	count := func() (n int) {
		_ = sharedDB.QueryRow("SELECT COUNT(*) FROM sessions WHERE template_id = ?", tpl.Id).Scan(&n)
		return n
	}
	before := count()
	run := func(local time.Time) {
		if _, err := schedule.ExpandDue(ctx, sharedDB, func(ctx context.Context, fn func(q *store.Queries) error) error {
			return booking.InTx(ctx, sharedDB, fn)
		}, local.UTC()); err != nil {
			t.Fatal(err)
		}
	}
	next := g.Today().AddDate(0, 0, 7)
	run(time.Date(next.Year(), next.Month(), next.Day(), 2, 0, 0, 0, g.Loc)) // before 03:00: nothing
	if count() != before {
		t.Fatalf("expanded before 03:00: %d → %d", before, count())
	}
	run(time.Date(next.Year(), next.Month(), next.Day(), 3, 5, 0, 0, g.Loc))
	if count() != before+1 {
		t.Fatalf("after a week: %d → %d", before, count())
	}
	run(time.Date(next.Year(), next.Month(), next.Day(), 4, 0, 0, 0, g.Loc)) // idempotent
	if count() != before+1 {
		t.Fatalf("second run: %d", count())
	}
}

// Every admin endpoint of this area only sees the caller's gym.
func TestCrossTenantAdmin(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	a := schedtest.NewGym(t, env, "")
	b := schedtest.NewGym(t, env, "")
	aSch, bSch := a.Schedule("A", true), b.Schedule("B", true)
	aAct, bAct := a.Activity("A act", 60, 5), b.Activity("B act", 60, 5)
	var aTpl, bTpl api.SessionTemplate
	tplBody := func(s, ac int64) map[string]any {
		return map[string]any{"schedule_id": s, "activity_id": ac, "weekday": 2, "start_local": "10:00", "duration_min": 60, "capacity": 5}
	}
	a.Env.Do("POST", a.A("/templates"), tplBody(aSch.Id, aAct.Id), a.AdminTok).Expect(t, 201).JSON(t, &aTpl)
	b.Env.Do("POST", b.A("/templates"), tplBody(bSch.Id, bAct.Id), b.AdminTok).Expect(t, 201).JSON(t, &bTpl)
	aSess := a.OneTime(aSch.Id, aAct.Id, 1, "10:00", 60, 5)
	bSess := b.OneTime(bSch.Id, bAct.Id, 1, "10:00", 60, 5)
	sessBody := func(s, ac int64) map[string]any {
		return map[string]any{"schedule_id": s, "activity_id": ac, "date": schedtest.Date(a.Today().AddDate(0, 0, 2)), "start_local": "10:00", "duration_min": 60, "capacity": 5}
	}

	cases := []struct {
		method, path string
		body         any
		code         string
	}{
		{"PATCH", a.A("/activities/%d", bAct.Id), map[string]any{"name": "x"}, "activity_not_found"},
		{"DELETE", a.A("/activities/%d?confirm=true", bAct.Id), nil, "activity_not_found"},
		{"PATCH", a.A("/schedules/%d", bSch.Id), map[string]any{"name": "x"}, "schedule_not_found"},
		{"DELETE", a.A("/schedules/%d?confirm=true", bSch.Id), nil, "schedule_not_found"},
		{"POST", a.A("/schedules/%d/publish", bSch.Id), nil, "schedule_not_found"},
		{"GET", a.A("/schedules/%d/week", bSch.Id), nil, "schedule_not_found"},
		{"POST", a.A("/templates"), tplBody(bSch.Id, aAct.Id), "schedule_not_found"},
		{"POST", a.A("/templates"), tplBody(aSch.Id, bAct.Id), "activity_not_found"},
		{"PATCH", a.A("/templates/%d", bTpl.Id), map[string]any{"capacity": 3}, "template_not_found"},
		{"PATCH", a.A("/templates/%d", aTpl.Id), map[string]any{"activity_id": bAct.Id}, "activity_not_found"},
		{"DELETE", a.A("/templates/%d?confirm=true", bTpl.Id), nil, "template_not_found"},
		{"POST", a.A("/sessions"), sessBody(bSch.Id, aAct.Id), "schedule_not_found"},
		{"POST", a.A("/sessions"), sessBody(aSch.Id, bAct.Id), "activity_not_found"},
		{"PATCH", a.A("/sessions/%d", bSess.Id), map[string]any{"capacity": 3}, "session_not_found"},
		{"PATCH", a.A("/sessions/%d", aSess.Id), map[string]any{"activity_id": bAct.Id}, "activity_not_found"},
		{"DELETE", a.A("/sessions/%d?confirm=true", bSess.Id), nil, "session_not_found"},
		{"POST", a.A("/sessions/%d/cancel", bSess.Id), nil, "session_not_found"},
		{"GET", a.A("/sessions/%d/roster", bSess.Id), nil, "session_not_found"},
	}
	for _, c := range cases {
		t.Run(c.method+" "+c.path, func(t *testing.T) {
			a.Env.Do(c.method, c.path, c.body, a.AdminTok).ExpectError(t, 404, c.code)
		})
	}

	// Admin A on gym B's slug: gym_not_found for every path of the area.
	for _, p := range []struct{ method, path string }{
		{"GET", "/activities"}, {"POST", "/activities"}, {"PATCH", fmt.Sprintf("/activities/%d", bAct.Id)}, {"DELETE", fmt.Sprintf("/activities/%d", bAct.Id)},
		{"GET", "/schedules"}, {"POST", "/schedules"}, {"PATCH", fmt.Sprintf("/schedules/%d", bSch.Id)}, {"DELETE", fmt.Sprintf("/schedules/%d", bSch.Id)},
		{"POST", fmt.Sprintf("/schedules/%d/publish", bSch.Id)}, {"GET", fmt.Sprintf("/schedules/%d/week", bSch.Id)},
		{"POST", "/templates"}, {"PATCH", fmt.Sprintf("/templates/%d", bTpl.Id)}, {"DELETE", fmt.Sprintf("/templates/%d", bTpl.Id)},
		{"POST", "/sessions"}, {"PATCH", fmt.Sprintf("/sessions/%d", bSess.Id)}, {"DELETE", fmt.Sprintf("/sessions/%d", bSess.Id)},
		{"POST", fmt.Sprintf("/sessions/%d/cancel", bSess.Id)}, {"GET", fmt.Sprintf("/sessions/%d/roster", bSess.Id)},
	} {
		r := a.Env.Do(p.method, b.A("%s", p.path), nil, a.AdminTok)
		if r.Status != 404 || r.ErrorCode() != "gym_not_found" {
			t.Errorf("%s %s: %d %s", p.method, p.path, r.Status, r.ErrorCode())
		}
	}

	// Lists show only the caller's gym; B is untouched.
	var al api.ActivityList
	a.Env.Do("GET", a.A("/activities"), nil, a.AdminTok).Expect(t, 200).JSON(t, &al)
	if len(al.Activities) != 1 || al.Activities[0].Id != aAct.Id {
		t.Fatalf("activities %+v", al)
	}
	var sl api.ScheduleList
	a.Env.Do("GET", a.A("/schedules"), nil, a.AdminTok).Expect(t, 200).JSON(t, &sl)
	if len(sl.Schedules) != 1 || sl.Schedules[0].Id != aSch.Id {
		t.Fatalf("schedules %+v", sl)
	}
	var ro api.Roster
	b.Env.Do("GET", b.A("/sessions/%d/roster", bSess.Id), nil, b.AdminTok).Expect(t, 200).JSON(t, &ro)
	if ro.Session.Status != "scheduled" || ro.Session.Capacity != 5 {
		t.Fatalf("gym B session changed: %+v", ro.Session)
	}

	// Teachers manage the timetable too.
	tu := testdb.User(t, env.DB, schedtest.Phone())
	testdb.Member(t, env.DB, a.Gym.ID, tu.ID, store.MembershipsRoleTeacher, "Profe")
	ttok := env.Login(tu.ID)
	a.Env.Do("POST", a.A("/sessions/%d/cancel", aSess.Id), nil, ttok).Expect(t, 200)
	// Students do not.
	st := a.NewStudent("Ana", aSch.Id)
	a.Env.Do("GET", a.A("/schedules"), nil, st.Tok).ExpectError(t, 404, "gym_not_found")
}
