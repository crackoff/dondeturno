package devseed

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"dondeturno/internal/database"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
)

// Activities, schedules, weekly classes and bookings from design/ (AdminActivities, AdminSchedule, Main).
// Dates are relative to now, so the calendar always has classes; re-running extends the schedules and books
// the next occurrences again (duplicates are skipped).

type seedActivity struct {
	name, color string
	durMin, cap int
}

var seedActivities = []seedActivity{
	{"Kayak Surf", "#E5484D", 120, 10},
	{"Kayak Todes", "#E5484D", 120, 12},
	{"Kayak Travesía", "#E5484D", 120, 10},
	{"SUP", "#46A758", 120, 8},
	{"Láser", "#3E63DD", 120, 6},
	{"Pampero", "#F76B15", 90, 6},
	{"Windsurf · Wingfoil", "#0797D6", 120, 8},
	{"Optimist", "#6E56CF", 120, 8},
	{"Espacio Adolescente", "#12A594", 120, 15},
	{"Escuela de Remo · Kayak", "#E5484D", 120, 10},
}

type seedClass struct {
	key      string // for bookings below
	activity string
	weekday  int
	start    string
	durMin   int
	capacity int
}

const (
	adultsSchedule = "Adultos · Verano"
	kidsSchedule   = "Niñas, niños y adolescentes · Verano"
)

var adultClasses = []seedClass{
	{"ksurf-tue", "Kayak Surf", 2, "08:00", 120, 10},
	{"sup-tue", "SUP", 2, "09:00", 120, 8},
	{"laser-wed", "Láser", 3, "09:00", 120, 6},
	{"wind-wed", "Windsurf · Wingfoil", 3, "11:00", 120, 8},
	{"ktodes-thu", "Kayak Todes", 4, "08:00", 120, 12},
	{"pampero-thu", "Pampero", 4, "10:00", 90, 6},
	{"sup-sat", "SUP", 6, "09:00", 120, 8},
	{"laser-sat", "Láser", 6, "11:00", 120, 6},
	{"wind-sat", "Windsurf · Wingfoil", 6, "14:30", 120, 8},
	{"pampero-sat", "Pampero", 6, "14:30", 90, 6},
	{"ktrav-sat", "Kayak Travesía", 6, "16:00", 120, 10},
	{"ktodes-sun", "Kayak Todes", 7, "09:30", 120, 12},
}

var kidsClasses = []seedClass{
	{"opti-wed", "Optimist", 3, "17:00", 120, 8},
	{"teen-fri", "Espacio Adolescente", 5, "18:00", 120, 15},
	{"opti-sat", "Optimist", 6, "10:00", 120, 8},
	{"remo-sun", "Escuela de Remo · Kayak", 7, "10:00", 120, 10},
}

// Next occurrence of each class → who is booked. "wind-wed" is full (8/8, "Agotado" for Laura); "sup-tue"
// overlaps Laura's Kayak Surf (gray "Anotarme"). Carla and Facundo booked before their hold.
var seedBookings = map[string][]string{
	"ksurf-tue":   {"Laura Martín", "Ana Torres", "Diego Pérez", "Elena Gómez"},
	"pampero-thu": {"Laura Martín", "Bruno Díaz", "Gabriela Romero", "Hernán López"},
	"wind-wed":    {"Ana Torres", "Bruno Díaz", "Carla Ruiz", "Diego Pérez", "Elena Gómez", "Facundo Silva", "Gabriela Romero", "Hernán López"},
	"sup-tue":     {"Bruno Díaz", "Gabriela Romero", "Hernán López", "Martina Sosa", "Facundo Silva"},
	"laser-wed":   {"Martina Sosa"},
	"ktodes-sun":  {"Ana Torres", "Elena Gómez", "Martina Sosa"},
}

func init() {
	Register(Step{Name: "schedule: activities, schedules, classes, bookings", Order: 20, Run: seedSchedule})
}

func seedSchedule(ctx context.Context, e *Env) error {
	q, g := e.Q, e.Gym
	loc, err := schedule.Location(g.Timezone)
	if err != nil {
		return err
	}
	today := schedule.LocalDate(e.Now, loc)

	acts := map[string]store.Activity{}
	for _, a := range seedActivities {
		act, err := q.GetActivityByName(ctx, store.GetActivityByNameParams{GymID: g.ID, Name: a.name})
		if errors.Is(err, sql.ErrNoRows) {
			id, err := q.CreateActivity(ctx, store.CreateActivityParams{
				GymID: g.ID, Name: a.name, Color: a.color, DefaultDurationMin: uint16(a.durMin), DefaultCapacity: uint16(a.cap),
			})
			if err != nil {
				return err
			}
			act, err = q.GetActivity(ctx, store.GetActivityParams{GymID: g.ID, ID: uint64(id)})
			if err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		acts[a.name] = act
	}

	keys := map[string]store.SessionTemplate{}
	adults, err := seedOneSchedule(ctx, e, adultsSchedule, adultClasses, acts, loc, today, keys)
	if err != nil {
		return err
	}
	if _, err := seedOneSchedule(ctx, e, kidsSchedule, kidsClasses, acts, loc, today, keys); err != nil {
		return err
	}

	// One-time class ("Única"): Kayak Travesía next Friday 17:00.
	fri := today.AddDate(0, 0, (5-schedule.ISOWeekday(today)+7)%7)
	if !schedule.LocalToUTC(fri, 17, 0, loc).After(e.Now) {
		fri = fri.AddDate(0, 0, 7)
	}
	start := schedule.LocalToUTC(fri, 17, 0, loc)
	week, err := q.ListWeekSessions(ctx, store.ListWeekSessionsParams{GymID: g.ID, ScheduleID: adults.ID, StartsAt: start, StartsAt_2: start.Add(time.Minute)})
	if err != nil {
		return err
	}
	if len(week) == 0 {
		if _, err := q.CreateOneTimeSession(ctx, store.CreateOneTimeSessionParams{
			GymID: g.ID, ScheduleID: adults.ID, ActivityID: acts["Kayak Travesía"].ID,
			StartsAt: start, EndsAt: start.Add(2 * time.Hour), Capacity: 10,
		}); err != nil {
			return err
		}
	}

	// Every seed student sees the adults schedule.
	for _, m := range e.StudentList {
		if err := q.AddScheduleAccess(ctx, store.AddScheduleAccessParams{GymID: g.ID, ScheduleID: adults.ID, MembershipID: m.ID}); err != nil {
			return err
		}
	}

	for key, names := range seedBookings {
		tpl := keys[key]
		next, err := q.ListTemplateFutureSessions(ctx, store.ListTemplateFutureSessionsParams{
			GymID: g.ID, TemplateID: sql.NullInt64{Int64: int64(tpl.ID), Valid: true}, StartsAt: e.Now,
		})
		if err != nil {
			return err
		}
		var s *store.Session
		for i := range next {
			if next[i].Status == store.SessionsStatusScheduled {
				s = &next[i]
				break
			}
		}
		if s == nil {
			continue
		}
		for _, name := range names {
			m := e.Students[name]
			_, err := q.InsertBooking(ctx, store.InsertBookingParams{
				GymID: g.ID, SessionID: s.ID, MembershipID: m.ID, UserID: m.UserID,
				StartsAt: s.StartsAt, EndsAt: s.EndsAt, CreatedAt: e.Now,
			})
			if err != nil && !database.IsDuplicate(err) {
				return err
			}
		}
	}
	return nil
}

// seedOneSchedule finds or creates a published schedule from a week ago to ~4 months ahead (extending it on
// re-runs), creates its weekly classes once and expands them.
func seedOneSchedule(ctx context.Context, e *Env, name string, classes []seedClass, acts map[string]store.Activity,
	loc *time.Location, today time.Time, keys map[string]store.SessionTemplate) (store.Schedule, error) {
	q, g := e.Q, e.Gym
	from, to := today.AddDate(0, 0, -7), today.AddDate(0, 0, 120)
	sch, err := q.GetScheduleByName(ctx, store.GetScheduleByNameParams{GymID: g.ID, Name: name})
	if errors.Is(err, sql.ErrNoRows) {
		id, err := q.CreateSchedule(ctx, store.CreateScheduleParams{GymID: g.ID, Name: name, ValidFrom: from, ValidTo: to})
		if err != nil {
			return sch, err
		}
		if sch, err = q.GetSchedule(ctx, store.GetScheduleParams{GymID: g.ID, ID: uint64(id)}); err != nil {
			return sch, err
		}
	} else if err != nil {
		return sch, err
	}
	if schedule.DateOf(sch.ValidTo).Before(to) {
		if err := q.UpdateSchedule(ctx, store.UpdateScheduleParams{Name: sch.Name, ValidFrom: sch.ValidFrom, ValidTo: to, GymID: g.ID, ID: sch.ID}); err != nil {
			return sch, err
		}
		sch.ValidTo = to
	}
	if err := q.PublishSchedule(ctx, store.PublishScheduleParams{PublishedAt: sql.NullTime{Time: e.Now, Valid: true}, GymID: g.ID, ID: sch.ID}); err != nil {
		return sch, err
	}
	tpls, err := q.ListScheduleTemplates(ctx, store.ListScheduleTemplatesParams{GymID: g.ID, ScheduleID: sch.ID})
	if err != nil {
		return sch, err
	}
	for _, c := range classes {
		h, m, _ := schedule.ParseClock(c.start)
		act := acts[c.activity]
		var found *store.SessionTemplate
		for i := range tpls {
			t := tpls[i]
			if t.ActivityID == act.ID && int(t.Weekday) == c.weekday && t.StartLocal == schedule.DBClock(h, m) {
				found = &t
				break
			}
		}
		if found == nil {
			id, err := q.CreateTemplate(ctx, store.CreateTemplateParams{
				GymID: g.ID, ScheduleID: sch.ID, ActivityID: act.ID, Weekday: uint8(c.weekday), StartLocal: schedule.DBClock(h, m),
				DurationMin: uint16(c.durMin), Capacity: uint16(c.capacity), ValidFrom: sch.ValidFrom, ValidTo: to,
			})
			if err != nil {
				return sch, err
			}
			t, err := q.GetTemplate(ctx, store.GetTemplateParams{GymID: g.ID, ID: uint64(id)})
			if err != nil {
				return sch, err
			}
			found = &t
		} else if schedule.DateOf(found.ValidTo).Before(to) {
			if err := q.UpdateTemplate(ctx, store.UpdateTemplateParams{
				ActivityID: found.ActivityID, Weekday: found.Weekday, StartLocal: found.StartLocal, DurationMin: found.DurationMin,
				Capacity: found.Capacity, ValidFrom: found.ValidFrom, ValidTo: to, UpdatedAt: e.Now, GymID: g.ID, ID: found.ID,
			}); err != nil {
				return sch, err
			}
			found.ValidTo = to
		}
		keys[c.key] = *found
		if _, err := schedule.Expand(ctx, q, *found, sch, loc, e.Now); err != nil {
			return sch, err
		}
	}
	return sch, nil
}
