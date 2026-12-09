package api

// Student calendar and bookings (§7). Rules live in internal/booking.

import (
	"context"
	"database/sql"
	"time"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/booking"
	"dondeturno/internal/database"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
)

// maxCalendarDays is the longest calendar range (inclusive days).
const maxCalendarDays = 42

// now is the request time (the auth clock, so tests can move it).
func (s *Server) now() time.Time {
	if s.Auth != nil && s.Auth.Now != nil {
		return s.Auth.Now().UTC().Truncate(time.Millisecond)
	}
	return database.Now()
}

func apiDate(t time.Time) openapi_types.Date { return openapi_types.Date{Time: schedule.DateOf(t)} }

// calRow is one session in the calendar, from either calendar query.
type calRow struct {
	ID, ScheduleID              uint64
	ScheduleName                string
	StartsAt, EndsAt            time.Time
	Capacity                    uint16
	ActivityID                  uint64
	ActivityName, ActivityColor string
	BookedCount, Mine           int64
	Scheduled                   bool
}

// calendarItem builds a card: mine are the user's booked classes (any gym) around the session.
func calendarItem(r calRow, mine []store.ListUserBookedBetweenRow, active bool, now time.Time) CalendarSession {
	spots := int(r.Capacity) - int(r.BookedCount)
	if spots < 0 {
		spots = 0
	}
	booked := r.Mine > 0
	var conflict *SessionConflict
	if !booked {
		for _, b := range mine {
			if b.SessionID != r.ID && b.StartsAt.Before(r.EndsAt) && b.EndsAt.After(r.StartsAt) {
				conflict = &SessionConflict{SessionId: int64(b.SessionID), ActivityName: b.ActivityName, GymName: b.GymName, StartsAt: b.StartsAt, EndsAt: b.EndsAt}
				break
			}
		}
	}
	return CalendarSession{
		Id:           int64(r.ID),
		Activity:     ActivityRef{Id: int64(r.ActivityID), Name: r.ActivityName, Color: r.ActivityColor},
		Schedule:     IdName{Id: int64(r.ScheduleID), Name: r.ScheduleName},
		StartsAt:     r.StartsAt,
		EndsAt:       r.EndsAt,
		DurationMin:  int(r.EndsAt.Sub(r.StartsAt) / time.Minute),
		Capacity:     int(r.Capacity),
		SpotsLeft:    spots,
		BookedByMe:   booked,
		ConflictWith: conflict,
		Bookable:     r.Scheduled && r.StartsAt.After(now) && spots > 0 && conflict == nil && active && !booked,
	}
}

func (s *Server) calendarSession(ctx context.Context, a *auth.GymAccess, userID, sessionID uint64) (CalendarSession, error) {
	q := s.Q()
	r, err := q.GetCalendarSession(ctx, store.GetCalendarSessionParams{MembershipID: a.MembershipID(), GymID: a.GymID(), ID: sessionID})
	if err != nil {
		return CalendarSession{}, err
	}
	mine, err := q.ListUserBookedBetween(ctx, store.ListUserBookedBetweenParams{UserID: userID, ToAt: r.EndsAt, FromAt: r.StartsAt})
	if err != nil {
		return CalendarSession{}, err
	}
	ms, err := q.GetMembership(ctx, store.GetMembershipParams{GymID: a.GymID(), ID: a.MembershipID()})
	if err != nil {
		return CalendarSession{}, err
	}
	return calendarItem(calRow{
		ID: r.ID, ScheduleID: r.ScheduleID, ScheduleName: r.ScheduleName, StartsAt: r.StartsAt, EndsAt: r.EndsAt,
		Capacity: r.Capacity, ActivityID: r.ActivityID, ActivityName: r.ActivityName, ActivityColor: r.ActivityColor,
		BookedCount: r.BookedCount, Mine: r.Mine, Scheduled: r.Status == store.SessionsStatusScheduled,
	}, mine, ms.Status == store.MembershipsStatusActive, s.now()), nil
}

// GetCalendar: (GET /gyms/{slug}/calendar)
func (s *Server) GetCalendar(ctx context.Context, req GetCalendarRequestObject) (GetCalendarResponseObject, error) {
	a, u := auth.MustGym(ctx), auth.MustUser(ctx)
	loc, err := schedule.Location(a.Gym.Timezone)
	if err != nil {
		return nil, err
	}
	now := s.now()
	from := schedule.LocalDate(now, loc)
	if req.Params.From != nil {
		from = schedule.DateOf(req.Params.From.Time)
	}
	to := from.AddDate(0, 0, 6)
	if req.Params.To != nil {
		to = schedule.DateOf(req.Params.To.Time)
	}
	if to.Before(from) || to.Sub(from) >= maxCalendarDays*24*time.Hour {
		return nil, apperr.BadRequest("date_range_invalid", "to must be from…from+41 days")
	}
	fromAt := schedule.LocalToUTC(from, 0, 0, loc)
	toAt := schedule.LocalToUTC(to.AddDate(0, 0, 1), 0, 0, loc)
	q := s.Q()
	rows, err := q.ListCalendarSessions(ctx, store.ListCalendarSessionsParams{MembershipID: a.MembershipID(), GymID: a.GymID(), FromAt: fromAt, ToAt: toAt})
	if err != nil {
		return nil, err
	}
	var mine []store.ListUserBookedBetweenRow
	if len(rows) > 0 {
		maxEnd := toAt
		for _, r := range rows {
			if r.EndsAt.After(maxEnd) {
				maxEnd = r.EndsAt
			}
		}
		if mine, err = q.ListUserBookedBetween(ctx, store.ListUserBookedBetweenParams{UserID: u.ID, ToAt: maxEnd, FromAt: fromAt}); err != nil {
			return nil, err
		}
	}
	active := a.Membership.Status == store.MembershipsStatusActive
	out := Calendar{
		From: apiDate(from), To: apiDate(to), Timezone: a.Gym.Timezone,
		MembershipStatus: MembershipStatus(a.Membership.Status), Sessions: make([]CalendarSession, 0, len(rows)),
	}
	for _, r := range rows {
		out.Sessions = append(out.Sessions, calendarItem(calRow{
			ID: r.ID, ScheduleID: r.ScheduleID, ScheduleName: r.ScheduleName, StartsAt: r.StartsAt, EndsAt: r.EndsAt,
			Capacity: r.Capacity, ActivityID: r.ActivityID, ActivityName: r.ActivityName, ActivityColor: r.ActivityColor,
			BookedCount: r.BookedCount, Mine: r.Mine, Scheduled: true,
		}, mine, active, now))
	}
	return GetCalendar200JSONResponse(out), nil
}

// BookSession: (POST /gyms/{slug}/sessions/{id}/booking)
func (s *Server) BookSession(ctx context.Context, req BookSessionRequestObject) (BookSessionResponseObject, error) {
	a, u := auth.MustGym(ctx), auth.MustUser(ctx)
	st := booking.Student{GymID: a.GymID(), MembershipID: a.MembershipID(), UserID: u.ID}
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		_, err := booking.Book(ctx, q, st, uint64(req.Id), s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	item, err := s.calendarSession(ctx, a, u.ID, uint64(req.Id))
	if err != nil {
		return nil, err
	}
	return BookSession201JSONResponse(item), nil
}

// CancelBooking: (DELETE /gyms/{slug}/sessions/{id}/booking)
func (s *Server) CancelBooking(ctx context.Context, req CancelBookingRequestObject) (CancelBookingResponseObject, error) {
	a, u := auth.MustGym(ctx), auth.MustUser(ctx)
	st := booking.Student{GymID: a.GymID(), MembershipID: a.MembershipID(), UserID: u.ID}
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		return booking.Cancel(ctx, q, st, uint64(req.Id), s.now())
	})
	if err != nil {
		return nil, err
	}
	item, err := s.calendarSession(ctx, a, u.ID, uint64(req.Id))
	if err != nil {
		return nil, err
	}
	return CancelBooking200JSONResponse(item), nil
}

// GetMyBookings: (GET /gyms/{slug}/my-bookings)
func (s *Server) GetMyBookings(ctx context.Context, req GetMyBookingsRequestObject) (GetMyBookingsResponseObject, error) {
	a := auth.MustGym(ctx)
	q := s.Q()
	var rows []store.ListMyBookingsRow
	if req.Params.Upcoming == nil || *req.Params.Upcoming {
		up, err := q.ListMyUpcomingBookings(ctx, store.ListMyUpcomingBookingsParams{GymID: a.GymID(), MembershipID: a.MembershipID(), EndsAt: s.now()})
		if err != nil {
			return nil, err
		}
		for _, r := range up {
			rows = append(rows, store.ListMyBookingsRow(r))
		}
	} else {
		var err error
		if rows, err = q.ListMyBookings(ctx, store.ListMyBookingsParams{GymID: a.GymID(), MembershipID: a.MembershipID()}); err != nil {
			return nil, err
		}
	}
	out := MyBookingList{Bookings: make([]MyBooking, 0, len(rows))}
	for _, r := range rows {
		out.Bookings = append(out.Bookings, MyBooking{
			Id: int64(r.ID), SessionId: int64(r.SessionID),
			Activity: ActivityRef{Id: int64(r.ActivityID), Name: r.ActivityName, Color: r.ActivityColor},
			Schedule: IdName{Id: int64(r.ScheduleID), Name: r.ScheduleName},
			StartsAt: r.StartsAt, EndsAt: r.EndsAt,
			Status: BookingStatus(r.Status), SessionStatus: SessionStatus(r.SessionStatus),
		})
	}
	return GetMyBookings200JSONResponse(out), nil
}
