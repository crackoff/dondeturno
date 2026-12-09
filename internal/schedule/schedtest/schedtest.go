// Package schedtest builds gyms, schedules, classes and students through the API for scheduling and booking
// tests (full stack on a test database).
package schedtest

import (
	"context"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

var seq atomic.Int64

// Phone returns a unique UY mobile in E.164.
func Phone() string {
	n := 200000 + seq.Add(1)
	return fmt.Sprintf("+59899%06d", n)
}

// Gym is a test gym with a signed-in admin.
type Gym struct {
	T        testing.TB
	Env      *apitest.Env
	Gym      store.Gym
	Loc      *time.Location
	Admin    store.User
	AdminTok string
}

// NewGym creates a gym in timezone tz (empty = America/Montevideo) with an admin.
func NewGym(t testing.TB, env *apitest.Env, tz string) *Gym {
	t.Helper()
	if tz == "" {
		tz = "America/Montevideo"
	}
	ctx := context.Background()
	q := store.New(env.DB)
	n := seq.Add(1)
	id, err := q.CreateGym(ctx, store.CreateGymParams{
		Slug: fmt.Sprintf("sg-%d", n), Name: fmt.Sprintf("Gym %d", n), Country: store.GymsCountryUY, Timezone: tz, Color: "#0A6E69",
	})
	if err != nil {
		t.Fatal(err)
	}
	g, err := q.GetGymByID(ctx, uint64(id))
	if err != nil {
		t.Fatal(err)
	}
	loc, err := schedule.Location(tz)
	if err != nil {
		t.Fatal(err)
	}
	u := testdb.User(t, env.DB, Phone())
	testdb.Member(t, env.DB, g.ID, u.ID, store.MembershipsRoleAdmin, "Admin")
	return &Gym{T: t, Env: env, Gym: g, Loc: loc, Admin: u, AdminTok: env.Login(u.ID)}
}

// A returns the admin API path; S the student one.
func (g *Gym) A(format string, args ...any) string {
	return "/api/v1/admin/" + g.Gym.Slug + fmt.Sprintf(format, args...)
}

func (g *Gym) S(format string, args ...any) string {
	return "/api/v1/gyms/" + g.Gym.Slug + fmt.Sprintf(format, args...)
}

// Today is the gym-local date (by the env clock).
func (g *Gym) Today() time.Time { return schedule.LocalDate(g.Env.Clock.Now(), g.Loc) }

// Date formats a date for the API.
func Date(d time.Time) string { return d.Format("2006-01-02") }

// Activity creates an activity.
func (g *Gym) Activity(name string, dur, capacity int) api.Activity {
	g.T.Helper()
	var a api.Activity
	g.Env.Do("POST", g.A("/activities"), map[string]any{"name": name, "color": "#46A758", "default_duration_min": dur, "default_capacity": capacity}, g.AdminTok).
		Expect(g.T, 201).JSON(g.T, &a)
	return a
}

// Schedule creates a schedule from a week ago to 90 days ahead; publish publishes it.
func (g *Gym) Schedule(name string, publish bool) api.Schedule {
	g.T.Helper()
	var s api.Schedule
	today := g.Today()
	g.Env.Do("POST", g.A("/schedules"), map[string]any{"name": name, "valid_from": Date(today.AddDate(0, 0, -7)), "valid_to": Date(today.AddDate(0, 0, 90))}, g.AdminTok).
		Expect(g.T, 201).JSON(g.T, &s)
	if publish {
		g.Env.Do("POST", g.A("/schedules/%d/publish", s.Id), nil, g.AdminTok).Expect(g.T, 200).JSON(g.T, &s)
	}
	return s
}

// Student is a signed-in student of the gym.
type Student struct {
	User       store.User
	Membership store.Membership
	Tok        string
}

// NewStudent creates a user with a student membership and access to the schedules.
func (g *Gym) NewStudent(name string, schedules ...int64) Student {
	g.T.Helper()
	u := testdb.User(g.T, g.Env.DB, Phone())
	return g.AddStudent(u, name, schedules...)
}

// AddStudent makes an existing user a student here (e.g. a second gym).
func (g *Gym) AddStudent(u store.User, name string, schedules ...int64) Student {
	g.T.Helper()
	m := testdb.Member(g.T, g.Env.DB, g.Gym.ID, u.ID, store.MembershipsRoleStudent, name)
	for _, s := range schedules {
		g.Grant(m, s)
	}
	return Student{User: u, Membership: m, Tok: g.Env.Login(u.ID)}
}

// Grant gives a student access to a schedule.
func (g *Gym) Grant(m store.Membership, scheduleID int64) {
	g.T.Helper()
	if err := store.New(g.Env.DB).AddScheduleAccess(context.Background(), store.AddScheduleAccessParams{GymID: g.Gym.ID, ScheduleID: uint64(scheduleID), MembershipID: m.ID}); err != nil {
		g.T.Fatal(err)
	}
}

// OneTime creates a one-time class days days from today at start (HH:MM).
func (g *Gym) OneTime(scheduleID, activityID int64, days int, start string, dur, capacity int) api.AdminSession {
	g.T.Helper()
	var s api.AdminSession
	g.Env.Do("POST", g.A("/sessions"), map[string]any{
		"schedule_id": scheduleID, "activity_id": activityID, "date": Date(g.Today().AddDate(0, 0, days)),
		"start_local": start, "duration_min": dur, "capacity": capacity,
	}, g.AdminTok).Expect(g.T, 201).JSON(g.T, &s)
	return s
}

// Calendar returns the student's calendar for days from today (default range when days == 0).
func (g *Gym) Calendar(tok string, days int) api.Calendar {
	g.T.Helper()
	var c api.Calendar
	path := g.S("/calendar")
	if days > 0 {
		path = g.S("/calendar?from=%s&to=%s", Date(g.Today()), Date(g.Today().AddDate(0, 0, days)))
	}
	g.Env.Do("GET", path, nil, tok).Expect(g.T, 200).JSON(g.T, &c)
	return c
}

// Find returns the calendar item for a session id.
func Find(c api.Calendar, id int64) (api.CalendarSession, bool) {
	for _, s := range c.Sessions {
		if s.Id == id {
			return s, true
		}
	}
	return api.CalendarSession{}, false
}

// Book books a session.
func (g *Gym) Book(tok string, id int64) *apitest.Response {
	return g.Env.Do("POST", g.S("/sessions/%d/booking", id), nil, tok)
}

// MyBookings lists the student's upcoming bookings (all=true: every booking).
func (g *Gym) MyBookings(tok string, all bool) []api.MyBooking {
	g.T.Helper()
	var l api.MyBookingList
	path := g.S("/my-bookings")
	if all {
		path += "?upcoming=false"
	}
	g.Env.Do("GET", path, nil, tok).Expect(g.T, 200).JSON(g.T, &l)
	return l.Bookings
}
