package booking_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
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

// setup: gym with a published schedule, an activity, one class tomorrow 10:00–12:00 with the given capacity.
func setup(t *testing.T, capacity int) (*schedtest.Gym, api.Schedule, api.Activity, api.AdminSession) {
	env := apitest.New(t, sharedDB)
	g := schedtest.NewGym(t, env, "")
	sch := g.Schedule("Adultos", true)
	act := g.Activity("Kayak Surf", 120, 10)
	s := g.OneTime(sch.Id, act.Id, 1, "10:00", 120, capacity)
	return g, sch, act, s
}

func TestBookAndCancel(t *testing.T) {
	t.Parallel()
	g, sch, _, s := setup(t, 3)
	st := g.NewStudent("Ana", sch.Id)

	c := g.Calendar(st.Tok, 0)
	if c.Timezone != "America/Montevideo" || c.MembershipStatus != "active" || schedtest.Date(c.From.Time) != schedtest.Date(g.Today()) {
		t.Fatalf("calendar header %+v", c)
	}
	item, ok := schedtest.Find(c, s.Id)
	if !ok || !item.Bookable || item.SpotsLeft != 3 || item.BookedByMe || item.ConflictWith != nil || item.DurationMin != 120 {
		t.Fatalf("before booking %+v", item)
	}

	var booked api.CalendarSession
	g.Book(st.Tok, s.Id).Expect(t, 201).JSON(t, &booked)
	if !booked.BookedByMe || booked.SpotsLeft != 2 || booked.Bookable {
		t.Fatalf("after booking %+v", booked)
	}
	g.Book(st.Tok, s.Id).ExpectError(t, 409, "already_booked")

	mine := g.MyBookings(st.Tok, false)
	if len(mine) != 1 || mine[0].SessionId != s.Id || mine[0].Status != "booked" || !mine[0].StartsAt.Equal(s.StartsAt) {
		t.Fatalf("my bookings %+v", mine)
	}

	var cancelled api.CalendarSession
	g.Env.Do("DELETE", g.S("/sessions/%d/booking", s.Id), nil, st.Tok).Expect(t, 200).JSON(t, &cancelled)
	if cancelled.BookedByMe || cancelled.SpotsLeft != 3 || !cancelled.Bookable {
		t.Fatalf("after cancel %+v", cancelled)
	}
	g.Env.Do("DELETE", g.S("/sessions/%d/booking", s.Id), nil, st.Tok).ExpectError(t, 404, "booking_not_found")
	if l := g.MyBookings(st.Tok, false); len(l) != 0 {
		t.Fatalf("upcoming after cancel %+v", l)
	}
	if l := g.MyBookings(st.Tok, true); len(l) != 1 || l[0].Status != "cancelled" {
		t.Fatalf("all after cancel %+v", l)
	}
	// Book again after cancelling (the cancelled row does not block: active_key is NULL).
	g.Book(st.Tok, s.Id).Expect(t, 201)
}

func TestSessionFull(t *testing.T) {
	t.Parallel()
	g, sch, _, s := setup(t, 1)
	a := g.NewStudent("Ana", sch.Id)
	b := g.NewStudent("Bruno", sch.Id)
	g.Book(a.Tok, s.Id).Expect(t, 201)
	g.Book(b.Tok, s.Id).ExpectError(t, 409, "session_full")
	item, _ := schedtest.Find(g.Calendar(b.Tok, 0), s.Id)
	if item.SpotsLeft != 0 || item.Bookable || item.BookedByMe {
		t.Fatalf("full for B %+v", item)
	}
	item, _ = schedtest.Find(g.Calendar(a.Tok, 0), s.Id)
	if item.SpotsLeft != 0 || !item.BookedByMe {
		t.Fatalf("full for A %+v", item)
	}
}

// Many students race for the last spot: exactly one wins. One student racing herself books once.
func TestConcurrentLastSpot(t *testing.T) {
	t.Parallel()
	g, sch, _, s := setup(t, 1)
	const n = 8
	students := make([]schedtest.Student, n)
	for i := range students {
		students[i] = g.NewStudent(fmt.Sprintf("S%d", i), sch.Id)
	}
	codes := make([]string, n)
	statuses := make([]int, n)
	var wg sync.WaitGroup
	for i := range students {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			r := g.Book(students[i].Tok, s.Id)
			statuses[i], codes[i] = r.Status, r.ErrorCode()
		}(i)
	}
	wg.Wait()
	wins := 0
	for i := range statuses {
		switch {
		case statuses[i] == 201:
			wins++
		case statuses[i] == 409 && codes[i] == "session_full":
		default:
			t.Fatalf("student %d: %d %s", i, statuses[i], codes[i])
		}
	}
	if wins != 1 {
		t.Fatalf("%d bookings for 1 spot", wins)
	}
	var count int
	if err := sharedDB.QueryRow("SELECT COUNT(*) FROM bookings WHERE session_id = ? AND status = 'booked'", s.Id).Scan(&count); err != nil || count != 1 {
		t.Fatalf("booked rows %d (%v)", count, err)
	}

	// Same student, parallel requests on a roomy class (double tap), several times: one 201, the rest 409.
	for round := 0; round < 3; round++ {
		s2 := g.OneTime(sch.Id, s.Activity.Id, 2+round, "10:00", 60, 5)
		me := g.NewStudent(fmt.Sprintf("Twice%d", round), sch.Id)
		var mu sync.Mutex
		res := map[string]int{}
		for i := 0; i < 6; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				r := g.Book(me.Tok, s2.Id)
				mu.Lock()
				res[fmt.Sprintf("%d %s", r.Status, r.ErrorCode())]++
				mu.Unlock()
			}()
		}
		wg.Wait()
		if res["201 "] != 1 || res["409 already_booked"] != 5 {
			t.Fatalf("same-student race, round %d: %v", round, res)
		}
	}
}

// Overlap is per person across gyms.
func TestOverlapAcrossGyms(t *testing.T) {
	t.Parallel()
	gA, schA, _, sA := setup(t, 5) // tomorrow 10:00–12:00 in gym A
	gB := schedtest.NewGym(t, gA.Env, "")
	schB := gB.Schedule("B", true)
	actB := gB.Activity("SUP", 120, 8)
	sB := gB.OneTime(schB.Id, actB.Id, 1, "11:00", 120, 8) // 11:00–13:00 overlaps
	sB2 := gB.OneTime(schB.Id, actB.Id, 1, "12:00", 60, 8) // 12:00–13:00 touches, no overlap
	stA := gA.NewStudent("Laura", schA.Id)
	stB := gB.AddStudent(stA.User, "Laura", schB.Id)

	gA.Book(stA.Tok, sA.Id).Expect(t, 201)
	r := gB.Book(stB.Tok, sB.Id).ExpectError(t, 409, "booking_overlap")
	var e struct {
		Error struct {
			Details struct {
				ConflictWith api.SessionConflict `json:"conflict_with"`
			} `json:"details"`
		} `json:"error"`
	}
	r.JSON(t, &e)
	if c := e.Error.Details.ConflictWith; c.SessionId != sA.Id || c.GymName != gA.Gym.Name || c.ActivityName != "Kayak Surf" {
		t.Fatalf("conflict %+v", c)
	}
	item, _ := schedtest.Find(gB.Calendar(stB.Tok, 0), sB.Id)
	if item.ConflictWith == nil || item.ConflictWith.SessionId != sA.Id || item.Bookable {
		t.Fatalf("calendar B %+v", item)
	}
	item2, _ := schedtest.Find(gB.Calendar(stB.Tok, 0), sB2.Id)
	if item2.ConflictWith != nil || !item2.Bookable {
		t.Fatalf("adjacent class %+v", item2)
	}
	gB.Book(stB.Tok, sB2.Id).Expect(t, 201)
	// After cancelling in A, B is free.
	gA.Env.Do("DELETE", gA.S("/sessions/%d/booking", sA.Id), nil, stA.Tok).Expect(t, 200)
	gB.Env.Do("DELETE", gB.S("/sessions/%d/booking", sB2.Id), nil, stB.Tok).Expect(t, 200)
	gB.Book(stB.Tok, sB.Id).Expect(t, 201)
}

func TestHoldAccessDraftSuspended(t *testing.T) {
	t.Parallel()
	g, sch, act, s := setup(t, 5)
	ctx := context.Background()
	q := store.New(sharedDB)

	held := g.NewStudent("Carla", sch.Id)
	if err := q.SetMembershipStatus(ctx, store.SetMembershipStatusParams{Status: store.MembershipsStatusHold, HoldSince: sql.NullTime{Time: time.Now(), Valid: true}, GymID: g.Gym.ID, ID: held.Membership.ID}); err != nil {
		t.Fatal(err)
	}
	c := g.Calendar(held.Tok, 0)
	item, ok := schedtest.Find(c, s.Id)
	if c.MembershipStatus != "hold" || !ok || item.Bookable {
		t.Fatalf("hold calendar %+v %+v", c.MembershipStatus, item)
	}
	g.Book(held.Tok, s.Id).ExpectError(t, 403, "membership_on_hold")

	// No access to the schedule: not in the calendar, booking refused.
	other := g.Schedule("Otro", true)
	so := g.OneTime(other.Id, act.Id, 1, "15:00", 60, 5)
	st := g.NewStudent("Diego", sch.Id)
	if _, ok := schedtest.Find(g.Calendar(st.Tok, 0), so.Id); ok {
		t.Fatal("session of a schedule without access is visible")
	}
	g.Book(st.Tok, so.Id).ExpectError(t, 403, "no_schedule_access")

	// Draft schedule: invisible even with access.
	draft := g.Schedule("Borrador", false)
	sd := g.OneTime(draft.Id, act.Id, 1, "16:00", 60, 5)
	g.Grant(st.Membership, draft.Id)
	if _, ok := schedtest.Find(g.Calendar(st.Tok, 0), sd.Id); ok {
		t.Fatal("draft schedule visible")
	}
	g.Book(st.Tok, sd.Id).ExpectError(t, 404, "session_not_found")

	// Another gym's session id → not found.
	g2 := schedtest.NewGym(t, g.Env, "")
	sch2 := g2.Schedule("X", true)
	s2 := g2.OneTime(sch2.Id, g2.Activity("Y", 60, 5).Id, 1, "10:00", 60, 5)
	g.Book(st.Tok, s2.Id).ExpectError(t, 404, "session_not_found")
	g.Env.Do("DELETE", g.S("/sessions/%d/booking", s2.Id), nil, st.Tok).ExpectError(t, 404, "booking_not_found")

	// Bad range.
	g.Env.Do("GET", g.S("/calendar?from=2026-12-10&to=2026-12-01"), nil, st.Tok).ExpectError(t, 400, "date_range_invalid")
	g.Env.Do("GET", g.S("/calendar?from=2026-12-01&to=2027-01-20"), nil, st.Tok).ExpectError(t, 400, "date_range_invalid")

	// Suspended gym.
	if err := q.SetGymStatus(ctx, store.SetGymStatusParams{Status: store.GymsStatusSuspended, ID: g.Gym.ID}); err != nil {
		t.Fatal(err)
	}
	g.Book(st.Tok, s.Id).ExpectError(t, 403, "gym_suspended")
}

func TestClosedAndStarted(t *testing.T) {
	t.Parallel()
	g, sch, act, s := setup(t, 5)
	st := g.NewStudent("Elena", sch.Id)

	// Cancelled by the admin: closed, and the booking is cancelled with it.
	s2 := g.OneTime(sch.Id, act.Id, 1, "14:00", 60, 5)
	g.Book(st.Tok, s2.Id).Expect(t, 201)
	g.Env.Do("POST", g.A("/sessions/%d/cancel", s2.Id), map[string]any{"reason": "Viento"}, g.AdminTok).Expect(t, 200)
	g.Book(st.Tok, s2.Id).ExpectError(t, 409, "session_closed")
	if _, ok := schedtest.Find(g.Calendar(st.Tok, 0), s2.Id); ok {
		t.Fatal("cancelled session in calendar")
	}
	all := g.MyBookings(st.Tok, true)
	if len(all) != 1 || all[0].Status != "cancelled" || all[0].SessionStatus != "cancelled" {
		t.Fatalf("my bookings after admin cancel %+v", all)
	}

	// Started: cannot book or cancel.
	g.Book(st.Tok, s.Id).Expect(t, 201)
	g.Env.Clock.Advance(s.StartsAt.Sub(g.Env.Clock.Now()) + time.Minute)
	tok := g.Env.Login(st.User.ID)
	g.Env.Do("DELETE", g.S("/sessions/%d/booking", s.Id), nil, tok).ExpectError(t, 409, "session_started")
	other := g.NewStudent("Late", sch.Id)
	g.Book(other.Tok, s.Id).ExpectError(t, 409, "session_closed")
	// Upcoming keeps the running class until it ends.
	if l := g.MyBookings(tok, false); len(l) != 1 || l[0].SessionId != s.Id {
		t.Fatalf("upcoming during class %+v", l)
	}
}

// details payloads are plain JSON objects the SPA can read.
func TestErrorDetailsShape(t *testing.T) {
	t.Parallel()
	g, sch, act, _ := setup(t, 5)
	st := g.NewStudent("Ana", sch.Id)
	a := g.OneTime(sch.Id, act.Id, 3, "10:00", 60, 5)
	b := g.OneTime(sch.Id, act.Id, 3, "10:30", 60, 5)
	g.Book(st.Tok, a.Id).Expect(t, 201)
	r := g.Book(st.Tok, b.Id).ExpectError(t, 409, "booking_overlap")
	var raw struct {
		Error struct {
			Details map[string]map[string]any `json:"details"`
		} `json:"error"`
	}
	if err := json.Unmarshal(r.Body, &raw); err != nil {
		t.Fatal(err)
	}
	cw := raw.Error.Details["conflict_with"]
	for _, k := range []string{"session_id", "activity_name", "gym_name", "starts_at", "ends_at"} {
		if _, ok := cw[k]; !ok {
			t.Fatalf("conflict_with lacks %s: %s", k, r.Body)
		}
	}
}
