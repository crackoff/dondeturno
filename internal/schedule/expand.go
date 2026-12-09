package schedule

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"dondeturno/internal/store"
)

// Window returns the dates [from, to] a template is expanded into today: from today (gym-local) for
// WindowDays, inside the template's and the schedule's ranges. from > to means nothing to expand.
func Window(tpl store.SessionTemplate, sch store.Schedule, today time.Time) (from, to time.Time) {
	from = MaxDate(today, DateOf(tpl.ValidFrom), DateOf(sch.ValidFrom))
	to = MinDate(today.AddDate(0, 0, WindowDays-1), DateOf(tpl.ValidTo), DateOf(sch.ValidTo))
	return from, to
}

// Expand creates the missing occurrences of tpl in its window (idempotent through
// UNIQUE (template_id, occurrence_date)); occurrences that would already have started are skipped.
// Returns how many sessions were created.
func Expand(ctx context.Context, q *store.Queries, tpl store.SessionTemplate, sch store.Schedule, loc *time.Location, now time.Time) (int, error) {
	h, m, err := ParseClock(tpl.StartLocal)
	if err != nil {
		return 0, err
	}
	from, to := Window(tpl, sch, LocalDate(now, loc))
	n := 0
	d := from.AddDate(0, 0, (int(tpl.Weekday)-ISOWeekday(from)+7)%7)
	for ; !d.After(to); d = d.AddDate(0, 0, 7) {
		start := LocalToUTC(d, h, m, loc)
		if !start.After(now) {
			continue
		}
		r, err := q.InsertOccurrence(ctx, store.InsertOccurrenceParams{
			GymID: tpl.GymID, ScheduleID: tpl.ScheduleID, ActivityID: tpl.ActivityID,
			TemplateID:     sql.NullInt64{Int64: int64(tpl.ID), Valid: true},
			OccurrenceDate: sql.NullTime{Time: d, Valid: true},
			StartsAt:       start, EndsAt: start.Add(time.Duration(tpl.DurationMin) * time.Minute),
			Capacity: tpl.Capacity,
		})
		if err != nil {
			return n, err
		}
		if r == 1 {
			n++
		}
	}
	if err := q.SetTemplateExpandedUntil(ctx, store.SetTemplateExpandedUntilParams{
		ExpandedUntil: sql.NullTime{Time: to, Valid: true}, GymID: tpl.GymID, ID: tpl.ID,
	}); err != nil {
		return n, err
	}
	return n, nil
}

// ExpandSchedule expands every template of a schedule.
func ExpandSchedule(ctx context.Context, q *store.Queries, sch store.Schedule, loc *time.Location, now time.Time) error {
	tpls, err := q.ListScheduleTemplates(ctx, store.ListScheduleTemplatesParams{GymID: sch.GymID, ScheduleID: sch.ID})
	if err != nil {
		return err
	}
	for _, t := range tpls {
		if _, err := Expand(ctx, q, t, sch, loc, now); err != nil {
			return err
		}
	}
	return nil
}

// ExpandHour is the gym-local hour from which the daily job extends the window.
const ExpandHour = 3

// ExpandDue is the daily job: for every template of an active gym whose window moved since its last expansion,
// it expands once it is ExpandHour or later in the gym's timezone (templates never expanded go at once).
// Each template runs in its own transaction, under its row lock. Returns the sessions created.
func ExpandDue(ctx context.Context, db *sql.DB, inTx func(ctx context.Context, fn func(q *store.Queries) error) error, now time.Time) (int, error) {
	rows, err := store.New(db).ListExpansionTemplates(ctx)
	if err != nil {
		return 0, err
	}
	total := 0
	var errs []error
	for _, r := range rows {
		loc, err := Location(r.Timezone)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		local := now.In(loc)
		today := DateOf(local)
		target := MinDate(today.AddDate(0, 0, WindowDays-1), DateOf(r.ValidTo), DateOf(r.ScheduleValidTo))
		if r.ExpandedUntil.Valid {
			if !DateOf(r.ExpandedUntil.Time).Before(target) || local.Hour() < ExpandHour {
				continue
			}
		}
		err = inTx(ctx, func(q *store.Queries) error {
			tpl, err := q.GetTemplateForUpdate(ctx, store.GetTemplateForUpdateParams{GymID: r.GymID, ID: r.ID})
			if errors.Is(err, sql.ErrNoRows) {
				return nil // deleted meanwhile
			}
			if err != nil {
				return err
			}
			sch, err := q.GetSchedule(ctx, store.GetScheduleParams{GymID: tpl.GymID, ID: tpl.ScheduleID})
			if err != nil {
				return err
			}
			n, err := Expand(ctx, q, tpl, sch, loc, now)
			total += n
			return err
		})
		if err != nil {
			errs = append(errs, err)
		}
	}
	return total, errors.Join(errs...)
}
