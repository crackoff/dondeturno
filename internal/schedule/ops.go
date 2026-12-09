package schedule

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/booking"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// All operations run inside the caller's transaction (q bound to it) and take the gym from the authorized
// membership. actor is the user id of the admin or teacher.

var (
	ErrScheduleNotFound = apperr.NotFound("schedule_not_found", "schedule not found")
	ErrTemplateNotFound = apperr.NotFound("template_not_found", "template not found")
	ErrActivityNotFound = apperr.NotFound("activity_not_found", "activity not found")
	ErrSessionNotFound  = apperr.NotFound("session_not_found", "session not found")
	errActivityArchived = apperr.Conflict("activity_archived", "activity is archived")
	errSessionStarted   = apperr.Conflict("session_started", "the class already started")
	errDateRange        = apperr.BadRequest("date_range_invalid", "valid_to is before valid_from")
	errDateOutOfRange   = apperr.BadRequest("date_out_of_range", "date outside the schedule or in the past")
	errBadTime          = apperr.BadRequest("validation_failed", "bad start_local")
	errBadWeekdays      = apperr.BadRequest("validation_failed", "send weekday or weekdays (1-7, no repeats)")
)

func confirmRequired(n int64) error {
	return apperr.Conflict("confirmation_required", "the change cancels booked places; repeat with confirm=true").
		WithDetails(map[string]any{"future_bookings": n})
}

func nullID(id uint64) sql.NullInt64 { return sql.NullInt64{Int64: int64(id), Valid: id != 0} }

func nullTime(t time.Time) sql.NullTime { return sql.NullTime{Time: t, Valid: true} }

func notFound(err, nf error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return nf
	}
	return err
}

// GetActivity loads an activity of the gym; requireActive rejects archived ones.
func GetActivity(ctx context.Context, q *store.Queries, gymID, id uint64, requireActive bool) (store.Activity, error) {
	a, err := q.GetActivity(ctx, store.GetActivityParams{GymID: gymID, ID: id})
	if err != nil {
		return a, notFound(err, ErrActivityNotFound)
	}
	if requireActive && !a.Active {
		return a, errActivityArchived
	}
	return a, nil
}

// removeSession takes a future session out of the timetable. With booking history it stays as a cancelled
// session (its bookings cancelled) so students see what happened; otherwise the row is deleted. detach also
// clears template_id (its template is about to be deleted).
func removeSession(ctx context.Context, q *store.Queries, s store.Session, now time.Time, actor uint64, detach bool) error {
	n, err := q.CountSessionBookingRows(ctx, store.CountSessionBookingRowsParams{GymID: s.GymID, SessionID: s.ID})
	if err != nil {
		return err
	}
	if n == 0 {
		return q.DeleteSessionRow(ctx, store.DeleteSessionRowParams{GymID: s.GymID, ID: s.ID})
	}
	if s.Status == store.SessionsStatusScheduled {
		if err := q.CancelSessionRow(ctx, store.CancelSessionRowParams{CancelledAt: nullTime(now), UpdatedAt: now, GymID: s.GymID, ID: s.ID}); err != nil {
			return err
		}
	}
	if _, err := q.CancelSessionBookings(ctx, store.CancelSessionBookingsParams{
		CancelledAt: nullTime(now), CancelledBy: nullID(actor), GymID: s.GymID, SessionID: s.ID,
	}); err != nil {
		return err
	}
	if detach && s.TemplateID.Valid {
		return q.DetachSession(ctx, store.DetachSessionParams{GymID: s.GymID, ID: s.ID})
	}
	return nil
}

func sessionIDs(ss []store.Session) []uint64 {
	ids := make([]uint64, len(ss))
	for i, s := range ss {
		ids[i] = s.ID
	}
	return ids
}

// lockForMove locks, like booking does, the users booked in the sessions before the session rows
// (user → session order everywhere avoids deadlocks), then re-reads the sessions FOR UPDATE and locks
// users that booked in between.
func lockForMove(ctx context.Context, q *store.Queries, gymID uint64, list func(forUpdate bool) ([]store.Session, error)) ([]store.Session, error) {
	done := map[uint64]bool{}
	lockUsers := func(ss []store.Session) error {
		if len(ss) == 0 {
			return nil
		}
		users, err := q.ListBookedUsersForSessions(ctx, store.ListBookedUsersForSessionsParams{GymID: gymID, Ids: sessionIDs(ss)})
		if err != nil {
			return err
		}
		return booking.LockUsers(ctx, q, users, done)
	}
	pre, err := list(false)
	if err != nil {
		return nil, err
	}
	if err := lockUsers(pre); err != nil {
		return nil, err
	}
	cur, err := list(true)
	if err != nil {
		return nil, err
	}
	return cur, lockUsers(cur)
}

func sumCounts(ss []store.Session, counts map[uint64]int64) int64 {
	var n int64
	for _, s := range ss {
		n += counts[s.ID]
	}
	return n
}

func parseStart(s string) (int, int, error) {
	h, m, err := ParseClock(s)
	if err != nil {
		return 0, 0, errBadTime
	}
	return h, m, nil
}

// Lock order everywhere: schedule → template → activity → user → session. Inserting sessions takes shared
// locks on their schedule, template and activity rows, so whoever inserts must already hold the locks that
// come before.

// LockTemplate locks the template's schedule row, then the template row.
func LockTemplate(ctx context.Context, q *store.Queries, gymID, id uint64) (store.SessionTemplate, store.Schedule, error) {
	var sch store.Schedule
	t, err := q.GetTemplate(ctx, store.GetTemplateParams{GymID: gymID, ID: id})
	if err != nil {
		return t, sch, notFound(err, ErrTemplateNotFound)
	}
	if sch, err = q.GetScheduleForUpdate(ctx, store.GetScheduleForUpdateParams{GymID: gymID, ID: t.ScheduleID}); err != nil {
		return t, sch, err
	}
	t, err = q.GetTemplateForUpdate(ctx, store.GetTemplateForUpdateParams{GymID: gymID, ID: id})
	return t, sch, notFound(err, ErrTemplateNotFound)
}

// ───────────────────────────── templates ─────────────────────────────

// TemplateInput creates a weekly class.
type TemplateInput struct {
	ScheduleID, ActivityID uint64
	Weekday                int
	StartLocal             string // HH:MM
	DurationMin, Capacity  int
	ValidFrom, ValidTo     *time.Time // default: the schedule's range
}

// CreateTemplate creates a weekly class and expands it right away.
func CreateTemplate(ctx context.Context, q *store.Queries, gym store.Gym, in TemplateInput, now time.Time) (store.SessionTemplate, error) {
	var tpl store.SessionTemplate
	loc, err := Location(gym.Timezone)
	if err != nil {
		return tpl, err
	}
	sch, err := q.GetScheduleForUpdate(ctx, store.GetScheduleForUpdateParams{GymID: gym.ID, ID: in.ScheduleID})
	if err != nil {
		return tpl, notFound(err, ErrScheduleNotFound)
	}
	if _, err := GetActivity(ctx, q, gym.ID, in.ActivityID, true); err != nil {
		return tpl, err
	}
	h, m, err := parseStart(in.StartLocal)
	if err != nil {
		return tpl, err
	}
	from, to := DateOf(sch.ValidFrom), DateOf(sch.ValidTo)
	if in.ValidFrom != nil {
		from = DateOf(*in.ValidFrom)
	}
	if in.ValidTo != nil {
		to = DateOf(*in.ValidTo)
	}
	if to.Before(from) {
		return tpl, errDateRange
	}
	id, err := q.CreateTemplate(ctx, store.CreateTemplateParams{
		GymID: gym.ID, ScheduleID: sch.ID, ActivityID: in.ActivityID, Weekday: uint8(in.Weekday),
		StartLocal: DBClock(h, m), DurationMin: uint16(in.DurationMin), Capacity: uint16(in.Capacity),
		ValidFrom: from, ValidTo: to,
	})
	if err != nil {
		return tpl, err
	}
	if tpl, err = q.GetTemplate(ctx, store.GetTemplateParams{GymID: gym.ID, ID: uint64(id)}); err != nil {
		return tpl, err
	}
	_, err = Expand(ctx, q, tpl, sch, loc, now)
	return tpl, err
}

// Weekdays turns the request's weekday / weekdays (exactly one of them) into a sorted list of distinct days.
func Weekdays(one *int, many *[]int) ([]int, error) {
	if (one == nil) == (many == nil) {
		return nil, errBadWeekdays
	}
	days := []int{}
	if one != nil {
		days = append(days, *one)
	} else {
		days = append(days, *many...)
	}
	if len(days) == 0 {
		return nil, errBadWeekdays
	}
	slices.Sort(days)
	for i, d := range days {
		if d < 1 || d > 7 || (i > 0 && days[i-1] == d) {
			return nil, errBadWeekdays
		}
	}
	return days, nil
}

// CreateTemplates creates the same weekly class on each of the given weekdays (one template per day), all in
// the caller's transaction: either every day is created or none.
func CreateTemplates(ctx context.Context, q *store.Queries, gym store.Gym, in TemplateInput, weekdays []int, now time.Time) ([]store.SessionTemplate, error) {
	out := make([]store.SessionTemplate, 0, len(weekdays))
	for _, d := range weekdays {
		one := in
		one.Weekday = d
		tpl, err := CreateTemplate(ctx, q, gym, one, now)
		if err != nil {
			return nil, err
		}
		out = append(out, tpl)
	}
	return out, nil
}

// TemplatePatch changes a weekly class; nil fields stay.
type TemplatePatch struct {
	ActivityID            *uint64
	Weekday               *int
	StartLocal            *string
	DurationMin, Capacity *int
	ValidFrom, ValidTo    *time.Time
}

// UpdateTemplate changes a weekly class. Future occurrences that have not started and were not edited on their
// own move with it (same week, new weekday/time), their bookings too, after the capacity and per-student
// overlap checks. Occurrences that fall outside the new range (or would now be in the past) are removed; if
// that cancels bookings, confirm is required.
func UpdateTemplate(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, p TemplatePatch, confirm bool, actor uint64, now time.Time) (store.SessionTemplate, error) {
	loc, err := Location(gym.Timezone)
	if err != nil {
		return store.SessionTemplate{}, err
	}
	tpl, sch, err := LockTemplate(ctx, q, gym.ID, id)
	if err != nil {
		return tpl, err
	}
	nt := tpl
	if p.ActivityID != nil && *p.ActivityID != tpl.ActivityID {
		if _, err := GetActivity(ctx, q, gym.ID, *p.ActivityID, true); err != nil {
			return tpl, err
		}
		nt.ActivityID = *p.ActivityID
	}
	if p.Weekday != nil {
		nt.Weekday = uint8(*p.Weekday)
	}
	if p.StartLocal != nil {
		h, m, err := parseStart(*p.StartLocal)
		if err != nil {
			return tpl, err
		}
		nt.StartLocal = DBClock(h, m)
	}
	if p.DurationMin != nil {
		nt.DurationMin = uint16(*p.DurationMin)
	}
	if p.Capacity != nil {
		nt.Capacity = uint16(*p.Capacity)
	}
	if p.ValidFrom != nil {
		nt.ValidFrom = DateOf(*p.ValidFrom)
	}
	if p.ValidTo != nil {
		nt.ValidTo = DateOf(*p.ValidTo)
	}
	if DateOf(nt.ValidTo).Before(DateOf(nt.ValidFrom)) {
		return tpl, errDateRange
	}
	h, m, err := ParseClock(nt.StartLocal)
	if err != nil {
		return tpl, err
	}
	delta := int(nt.Weekday) - int(tpl.Weekday)
	dur := time.Duration(nt.DurationMin) * time.Minute
	effFrom := MaxDate(DateOf(nt.ValidFrom), DateOf(sch.ValidFrom))
	effTo := MinDate(DateOf(nt.ValidTo), DateOf(sch.ValidTo))

	sessions, err := lockForMove(ctx, q, gym.ID, func(forUpdate bool) ([]store.Session, error) {
		arg := store.ListTemplateFutureSessionsParams{GymID: gym.ID, TemplateID: nullID(tpl.ID), StartsAt: now}
		if forUpdate {
			return q.ListTemplateFutureSessionsForUpdate(ctx, store.ListTemplateFutureSessionsForUpdateParams(arg))
		}
		return q.ListTemplateFutureSessions(ctx, arg)
	})
	if err != nil {
		return tpl, err
	}
	type move struct {
		s          store.Session
		date       time.Time
		start, end time.Time
	}
	var moves []move
	var removes []store.Session
	for _, s := range sessions {
		if s.Overridden || !s.OccurrenceDate.Valid {
			continue
		}
		d := DateOf(s.OccurrenceDate.Time).AddDate(0, 0, delta)
		st := LocalToUTC(d, h, m, loc)
		if d.Before(effFrom) || d.After(effTo) || !st.After(now) {
			removes = append(removes, s)
			continue
		}
		moves = append(moves, move{s: s, date: d, start: st, end: st.Add(dur)})
	}
	all := append([]store.Session(nil), removes...)
	for _, mv := range moves {
		all = append(all, mv.s)
	}
	counts, err := booking.BookedCounts(ctx, q, gym.ID, sessionIDs(all))
	if err != nil {
		return tpl, err
	}
	var capConf []booking.CapacityConflict
	for _, mv := range moves {
		if n := counts[mv.s.ID]; n > int64(nt.Capacity) {
			capConf = append(capConf, booking.CapacityConflict{SessionID: mv.s.ID, StartsAt: mv.s.StartsAt, BookedCount: n})
		}
	}
	if len(capConf) > 0 {
		return tpl, apperr.Conflict("capacity_below_bookings", "capacity below current bookings").WithDetails(map[string]any{"sessions": capConf})
	}
	if lost := sumCounts(removes, counts); lost > 0 && !confirm {
		return tpl, confirmRequired(lost)
	}
	if err := q.UpdateTemplate(ctx, store.UpdateTemplateParams{
		ActivityID: nt.ActivityID, Weekday: nt.Weekday, StartLocal: nt.StartLocal, DurationMin: nt.DurationMin,
		Capacity: nt.Capacity, ValidFrom: nt.ValidFrom, ValidTo: nt.ValidTo, UpdatedAt: now, GymID: gym.ID, ID: tpl.ID,
	}); err != nil {
		return tpl, err
	}
	for _, s := range removes {
		if err := removeSession(ctx, q, s, now, actor, false); err != nil {
			return tpl, err
		}
	}
	var moved []uint64
	for _, mv := range moves {
		err := q.UpdateSessionRow(ctx, store.UpdateSessionRowParams{
			ActivityID: nt.ActivityID, OccurrenceDate: nullTime(mv.date), StartsAt: mv.start, EndsAt: mv.end,
			Capacity: nt.Capacity, Overridden: false, UpdatedAt: now, GymID: gym.ID, ID: mv.s.ID,
		})
		if database.IsDuplicate(err) {
			// A kept (cancelled) occurrence already holds that date: this one goes.
			if err := removeSession(ctx, q, mv.s, now, actor, false); err != nil {
				return tpl, err
			}
			continue
		}
		if err != nil {
			return tpl, err
		}
		if !mv.start.Equal(mv.s.StartsAt) || !mv.end.Equal(mv.s.EndsAt) {
			if err := q.MoveSessionBookings(ctx, store.MoveSessionBookingsParams{StartsAt: mv.start, EndsAt: mv.end, GymID: gym.ID, SessionID: mv.s.ID}); err != nil {
				return tpl, err
			}
			moved = append(moved, mv.s.ID)
		}
	}
	if err := booking.CheckOverlaps(ctx, q, gym.ID, moved); err != nil {
		return tpl, err
	}
	if nt, err = q.GetTemplate(ctx, store.GetTemplateParams{GymID: gym.ID, ID: tpl.ID}); err != nil {
		return nt, err
	}
	_, err = Expand(ctx, q, nt, sch, loc, now)
	return nt, err
}

// DeleteTemplate deletes a weekly class: its future sessions go (with confirm when that cancels bookings),
// past ones stay as history without the template.
func DeleteTemplate(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, confirm bool, actor uint64, now time.Time) error {
	tpl, _, err := LockTemplate(ctx, q, gym.ID, id)
	if err != nil {
		return err
	}
	fut, err := q.ListTemplateFutureSessionsForUpdate(ctx, store.ListTemplateFutureSessionsForUpdateParams{GymID: gym.ID, TemplateID: nullID(tpl.ID), StartsAt: now})
	if err != nil {
		return err
	}
	counts, err := booking.BookedCounts(ctx, q, gym.ID, sessionIDs(fut))
	if err != nil {
		return err
	}
	if n := sumCounts(fut, counts); n > 0 && !confirm {
		return confirmRequired(n)
	}
	for _, s := range fut {
		if err := removeSession(ctx, q, s, now, actor, true); err != nil {
			return err
		}
	}
	if err := q.DetachTemplateSessions(ctx, store.DetachTemplateSessionsParams{GymID: gym.ID, TemplateID: nullID(tpl.ID)}); err != nil {
		return err
	}
	return q.DeleteTemplate(ctx, store.DeleteTemplateParams{GymID: gym.ID, ID: tpl.ID})
}

// ───────────────────────────── sessions ─────────────────────────────

// SessionInput creates a one-time class.
type SessionInput struct {
	ScheduleID, ActivityID uint64
	Date                   time.Time
	StartLocal             string
	DurationMin, Capacity  int
}

// CreateOneTime creates a one-time class inside the schedule's range, in the future.
func CreateOneTime(ctx context.Context, q *store.Queries, gym store.Gym, in SessionInput, now time.Time) (store.Session, error) {
	var s store.Session
	loc, err := Location(gym.Timezone)
	if err != nil {
		return s, err
	}
	sch, err := q.GetSchedule(ctx, store.GetScheduleParams{GymID: gym.ID, ID: in.ScheduleID})
	if err != nil {
		return s, notFound(err, ErrScheduleNotFound)
	}
	if _, err := GetActivity(ctx, q, gym.ID, in.ActivityID, true); err != nil {
		return s, err
	}
	h, m, err := parseStart(in.StartLocal)
	if err != nil {
		return s, err
	}
	d := DateOf(in.Date)
	st := LocalToUTC(d, h, m, loc)
	if d.Before(DateOf(sch.ValidFrom)) || d.After(DateOf(sch.ValidTo)) || !st.After(now) {
		return s, errDateOutOfRange
	}
	id, err := q.CreateOneTimeSession(ctx, store.CreateOneTimeSessionParams{
		GymID: gym.ID, ScheduleID: sch.ID, ActivityID: in.ActivityID, StartsAt: st,
		EndsAt: st.Add(time.Duration(in.DurationMin) * time.Minute), Capacity: uint16(in.Capacity),
	})
	if err != nil {
		return s, err
	}
	return q.GetSession(ctx, store.GetSessionParams{GymID: gym.ID, ID: uint64(id)})
}

// SessionPatch changes one session; nil fields stay.
type SessionPatch struct {
	ActivityID            *uint64
	Date                  *time.Time
	StartLocal            *string
	DurationMin, Capacity *int
}

// UpdateSession edits one session (a weekly occurrence becomes overridden: template edits no longer move it).
// Bookings move with it after the capacity and overlap checks.
func UpdateSession(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, p SessionPatch, now time.Time) (store.Session, error) {
	var s store.Session
	loc, err := Location(gym.Timezone)
	if err != nil {
		return s, err
	}
	list, err := lockForMove(ctx, q, gym.ID, func(forUpdate bool) ([]store.Session, error) {
		var s store.Session
		var err error
		if forUpdate {
			s, err = q.GetSessionForUpdate(ctx, store.GetSessionForUpdateParams{GymID: gym.ID, ID: id})
		} else {
			s, err = q.GetSession(ctx, store.GetSessionParams{GymID: gym.ID, ID: id})
		}
		if err != nil {
			return nil, notFound(err, ErrSessionNotFound)
		}
		return []store.Session{s}, nil
	})
	if err != nil {
		return s, err
	}
	s = list[0]
	if !s.StartsAt.After(now) {
		return s, errSessionStarted
	}
	activityID := s.ActivityID
	if p.ActivityID != nil && *p.ActivityID != s.ActivityID {
		if _, err := GetActivity(ctx, q, gym.ID, *p.ActivityID, true); err != nil {
			return s, err
		}
		activityID = *p.ActivityID
	}
	local := s.StartsAt.In(loc)
	d, h, m := DateOf(local), local.Hour(), local.Minute()
	dur := s.EndsAt.Sub(s.StartsAt)
	if p.Date != nil {
		d = DateOf(*p.Date)
	}
	if p.StartLocal != nil {
		if h, m, err = parseStart(*p.StartLocal); err != nil {
			return s, err
		}
	}
	if p.DurationMin != nil {
		dur = time.Duration(*p.DurationMin) * time.Minute
	}
	capacity := s.Capacity
	if p.Capacity != nil {
		capacity = uint16(*p.Capacity)
	}
	st := LocalToUTC(d, h, m, loc)
	end := st.Add(dur)
	timesChanged := !st.Equal(s.StartsAt) || !end.Equal(s.EndsAt)
	if p.Date != nil || p.StartLocal != nil {
		sch, err := q.GetSchedule(ctx, store.GetScheduleParams{GymID: gym.ID, ID: s.ScheduleID})
		if err != nil {
			return s, err
		}
		if d.Before(DateOf(sch.ValidFrom)) || d.After(DateOf(sch.ValidTo)) || !st.After(now) {
			return s, errDateOutOfRange
		}
	}
	n, err := q.CountBooked(ctx, store.CountBookedParams{GymID: gym.ID, SessionID: s.ID})
	if err != nil {
		return s, err
	}
	if n > int64(capacity) {
		return s, apperr.Conflict("capacity_below_bookings", "capacity below current bookings").WithDetails(map[string]any{
			"sessions": []booking.CapacityConflict{{SessionID: s.ID, StartsAt: s.StartsAt, BookedCount: n}},
		})
	}
	if err := q.UpdateSessionRow(ctx, store.UpdateSessionRowParams{
		ActivityID: activityID, OccurrenceDate: s.OccurrenceDate, StartsAt: st, EndsAt: end, Capacity: capacity,
		Overridden: s.Overridden || s.TemplateID.Valid, UpdatedAt: now, GymID: gym.ID, ID: s.ID,
	}); err != nil {
		return s, err
	}
	if timesChanged {
		if err := q.MoveSessionBookings(ctx, store.MoveSessionBookingsParams{StartsAt: st, EndsAt: end, GymID: gym.ID, SessionID: s.ID}); err != nil {
			return s, err
		}
		if err := booking.CheckOverlaps(ctx, q, gym.ID, []uint64{s.ID}); err != nil {
			return s, err
		}
	}
	return q.GetSession(ctx, store.GetSessionParams{GymID: gym.ID, ID: s.ID})
}

// DeleteSession deletes a one-time session. With booking history it stays as cancelled instead (students see
// it cancelled); booked places need confirm.
func DeleteSession(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, confirm bool, actor uint64, now time.Time) error {
	s, err := q.GetSessionForUpdate(ctx, store.GetSessionForUpdateParams{GymID: gym.ID, ID: id})
	if err != nil {
		return notFound(err, ErrSessionNotFound)
	}
	if s.TemplateID.Valid {
		return apperr.Conflict("session_is_recurring", "weekly occurrences are cancelled, not deleted")
	}
	if !s.StartsAt.After(now) {
		return errSessionStarted
	}
	n, err := q.CountBooked(ctx, store.CountBookedParams{GymID: gym.ID, SessionID: s.ID})
	if err != nil {
		return err
	}
	if n > 0 && !confirm {
		return confirmRequired(n)
	}
	return removeSession(ctx, q, s, now, actor, false)
}

// CancelSession cancels one date and its bookings in the same transaction, with an audit entry.
func CancelSession(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, reason string, actor uint64, now time.Time) (store.Session, error) {
	s, err := q.GetSessionForUpdate(ctx, store.GetSessionForUpdateParams{GymID: gym.ID, ID: id})
	if err != nil {
		return s, notFound(err, ErrSessionNotFound)
	}
	if s.Status == store.SessionsStatusCancelled {
		return s, apperr.Conflict("session_already_cancelled", "session already cancelled")
	}
	if !s.StartsAt.After(now) {
		return s, errSessionStarted
	}
	if err := q.CancelSessionRow(ctx, store.CancelSessionRowParams{
		CancelReason: sql.NullString{String: reason, Valid: reason != ""}, CancelledAt: nullTime(now), UpdatedAt: now,
		GymID: gym.ID, ID: s.ID,
	}); err != nil {
		return s, err
	}
	n, err := q.CancelSessionBookings(ctx, store.CancelSessionBookingsParams{CancelledAt: nullTime(now), CancelledBy: nullID(actor), GymID: gym.ID, SessionID: s.ID})
	if err != nil {
		return s, err
	}
	data, _ := json.Marshal(map[string]any{"reason": reason, "starts_at": s.StartsAt, "cancelled_bookings": n})
	if err := q.InsertAudit(ctx, store.InsertAuditParams{
		GymID: nullID(gym.ID), ActorUserID: nullID(actor), Action: "session.cancel", Entity: "session",
		EntityID: nullID(s.ID), Data: data,
	}); err != nil {
		return s, err
	}
	return q.GetSession(ctx, store.GetSessionParams{GymID: gym.ID, ID: s.ID})
}

// ───────────────────────────── schedules ─────────────────────────────

// SchedulePatch changes a schedule; nil fields stay.
type SchedulePatch struct {
	Name               *string
	ValidFrom, ValidTo *time.Time
}

// UpdateSchedule renames it or changes its range: future sessions outside the new range are removed (confirm
// when that cancels bookings) and the templates re-expand.
func UpdateSchedule(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, p SchedulePatch, confirm bool, actor uint64, now time.Time) (store.Schedule, error) {
	sch, err := q.GetScheduleForUpdate(ctx, store.GetScheduleForUpdateParams{GymID: gym.ID, ID: id})
	if err != nil {
		return sch, notFound(err, ErrScheduleNotFound)
	}
	loc, err := Location(gym.Timezone)
	if err != nil {
		return sch, err
	}
	name, from, to := sch.Name, DateOf(sch.ValidFrom), DateOf(sch.ValidTo)
	if p.Name != nil {
		name = *p.Name
	}
	if p.ValidFrom != nil {
		from = DateOf(*p.ValidFrom)
	}
	if p.ValidTo != nil {
		to = DateOf(*p.ValidTo)
	}
	if to.Before(from) {
		return sch, errDateRange
	}
	rangeChanged := !from.Equal(DateOf(sch.ValidFrom)) || !to.Equal(DateOf(sch.ValidTo))
	if rangeChanged {
		fut, err := q.ListScheduleFutureSessionsForUpdate(ctx, store.ListScheduleFutureSessionsForUpdateParams{GymID: gym.ID, ScheduleID: sch.ID, StartsAt: now})
		if err != nil {
			return sch, err
		}
		var out []store.Session
		for _, s := range fut {
			d := LocalDate(s.StartsAt, loc)
			if d.Before(from) || d.After(to) {
				out = append(out, s)
			}
		}
		counts, err := booking.BookedCounts(ctx, q, gym.ID, sessionIDs(out))
		if err != nil {
			return sch, err
		}
		if n := sumCounts(out, counts); n > 0 && !confirm {
			return sch, confirmRequired(n)
		}
		for _, s := range out {
			if err := removeSession(ctx, q, s, now, actor, false); err != nil {
				return sch, err
			}
		}
	}
	if err := q.UpdateSchedule(ctx, store.UpdateScheduleParams{Name: name, ValidFrom: from, ValidTo: to, GymID: gym.ID, ID: sch.ID}); err != nil {
		return sch, err
	}
	if sch, err = q.GetSchedule(ctx, store.GetScheduleParams{GymID: gym.ID, ID: id}); err != nil {
		return sch, err
	}
	if rangeChanged {
		err = ExpandSchedule(ctx, q, sch, loc, now)
	}
	return sch, err
}

// DeleteSchedule deletes a schedule with its templates, sessions, bookings and access rows (confirm when future
// bookings exist).
func DeleteSchedule(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, confirm bool, now time.Time) error {
	sch, err := q.GetScheduleForUpdate(ctx, store.GetScheduleForUpdateParams{GymID: gym.ID, ID: id})
	if err != nil {
		return notFound(err, ErrScheduleNotFound)
	}
	fut, err := q.ListScheduleFutureSessionsForUpdate(ctx, store.ListScheduleFutureSessionsForUpdateParams{GymID: gym.ID, ScheduleID: sch.ID, StartsAt: now})
	if err != nil {
		return err
	}
	counts, err := booking.BookedCounts(ctx, q, gym.ID, sessionIDs(fut))
	if err != nil {
		return err
	}
	if n := sumCounts(fut, counts); n > 0 && !confirm {
		return confirmRequired(n)
	}
	if err := q.DeleteScheduleBookings(ctx, store.DeleteScheduleBookingsParams{GymID: gym.ID, ScheduleID: sch.ID}); err != nil {
		return err
	}
	if err := q.DeleteScheduleSessions(ctx, store.DeleteScheduleSessionsParams{GymID: gym.ID, ScheduleID: sch.ID}); err != nil {
		return err
	}
	if err := q.DeleteScheduleTemplates(ctx, store.DeleteScheduleTemplatesParams{GymID: gym.ID, ScheduleID: sch.ID}); err != nil {
		return err
	}
	return q.DeleteSchedule(ctx, store.DeleteScheduleParams{GymID: gym.ID, ID: sch.ID})
}

// ───────────────────────────── activities ─────────────────────────────

// DeleteActivity removes the activity's templates and future sessions (confirm when that cancels bookings).
// An activity that still has sessions (history) is archived instead of deleted. Returns true if archived.
func DeleteActivity(ctx context.Context, q *store.Queries, gym store.Gym, id uint64, confirm bool, actor uint64, now time.Time) (bool, error) {
	if _, err := q.GetActivity(ctx, store.GetActivityParams{GymID: gym.ID, ID: id}); err != nil {
		return false, notFound(err, ErrActivityNotFound)
	}
	lockTemplates := func() ([]store.SessionTemplate, error) {
		pre, err := q.ListActivityTemplates(ctx, store.ListActivityTemplatesParams{GymID: gym.ID, ActivityID: id})
		if err != nil {
			return nil, err
		}
		slices.SortFunc(pre, func(a, b store.SessionTemplate) int {
			return cmp.Or(cmp.Compare(a.ScheduleID, b.ScheduleID), cmp.Compare(a.ID, b.ID))
		})
		var out []store.SessionTemplate
		for _, t := range pre {
			t, _, err := LockTemplate(ctx, q, gym.ID, t.ID)
			if errors.Is(err, ErrTemplateNotFound) {
				continue
			}
			if err != nil {
				return nil, err
			}
			out = append(out, t)
		}
		return out, nil
	}
	if _, err := lockTemplates(); err != nil {
		return false, err
	}
	act, err := q.GetActivityForUpdate(ctx, store.GetActivityForUpdateParams{GymID: gym.ID, ID: id})
	if err != nil {
		return false, notFound(err, ErrActivityNotFound)
	}
	tpls, err := lockTemplates() // and any added meanwhile
	if err != nil {
		return false, err
	}
	tplSet := map[uint64]bool{}
	fut, err := q.ListActivityFutureSessionsForUpdate(ctx, store.ListActivityFutureSessionsForUpdateParams{GymID: gym.ID, ActivityID: act.ID, StartsAt: now})
	if err != nil {
		return false, err
	}
	seen := map[uint64]bool{}
	for _, s := range fut {
		seen[s.ID] = true
	}
	for _, t := range tpls {
		tplSet[t.ID] = true
		ss, err := q.ListTemplateFutureSessionsForUpdate(ctx, store.ListTemplateFutureSessionsForUpdateParams{GymID: gym.ID, TemplateID: nullID(t.ID), StartsAt: now})
		if err != nil {
			return false, err
		}
		for _, s := range ss {
			if !seen[s.ID] {
				seen[s.ID] = true
				fut = append(fut, s)
			}
		}
	}
	counts, err := booking.BookedCounts(ctx, q, gym.ID, sessionIDs(fut))
	if err != nil {
		return false, err
	}
	if n := sumCounts(fut, counts); n > 0 && !confirm {
		return false, confirmRequired(n)
	}
	for _, s := range fut {
		detach := s.TemplateID.Valid && tplSet[uint64(s.TemplateID.Int64)]
		if err := removeSession(ctx, q, s, now, actor, detach); err != nil {
			return false, err
		}
	}
	for _, t := range tpls {
		if err := q.DetachTemplateSessions(ctx, store.DetachTemplateSessionsParams{GymID: gym.ID, TemplateID: nullID(t.ID)}); err != nil {
			return false, err
		}
		if err := q.DeleteTemplate(ctx, store.DeleteTemplateParams{GymID: gym.ID, ID: t.ID}); err != nil {
			return false, err
		}
	}
	left, err := q.CountActivitySessions(ctx, store.CountActivitySessionsParams{GymID: gym.ID, ActivityID: act.ID})
	if err != nil {
		return false, err
	}
	if left > 0 {
		return true, q.UpdateActivity(ctx, store.UpdateActivityParams{
			Name: act.Name, Color: act.Color, DefaultDurationMin: act.DefaultDurationMin, DefaultCapacity: act.DefaultCapacity,
			Active: false, GymID: gym.ID, ID: act.ID,
		})
	}
	return false, q.DeleteActivity(ctx, store.DeleteActivityParams{GymID: gym.ID, ID: act.ID})
}
