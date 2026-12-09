// Package booking enforces the booking rules of §7 inside one transaction: the user row is locked first
// (one booking at a time per person, across gyms), then the session row (one booking at a time per session).
package booking

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"time"

	"github.com/go-sql-driver/mysql"

	"dondeturno/internal/apperr"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// SessionConflict is my other booked class that overlaps (API `SessionConflict`).
type SessionConflict struct {
	SessionID    uint64    `json:"session_id"`
	ActivityName string    `json:"activity_name"`
	GymName      string    `json:"gym_name"`
	StartsAt     time.Time `json:"starts_at"`
	EndsAt       time.Time `json:"ends_at"`
}

// CapacityConflict is an item of `details.sessions` for capacity_below_bookings.
type CapacityConflict struct {
	SessionID   uint64    `json:"session_id"`
	StartsAt    time.Time `json:"starts_at"`
	BookedCount int64     `json:"booked_count"`
}

// OverlapConflict is an item of `details.students` for booking_overlap on admin edits.
type OverlapConflict struct {
	MembershipID uint64          `json:"membership_id"`
	FullName     string          `json:"full_name"`
	SessionID    uint64          `json:"session_id"`
	StartsAt     time.Time       `json:"starts_at"`
	ConflictWith SessionConflict `json:"conflict_with"`
}

// Student is the caller of the student endpoints.
type Student struct {
	GymID        uint64
	MembershipID uint64
	UserID       uint64
}

// Book books a place in a session for the student. Runs inside the caller's transaction.
func Book(ctx context.Context, q *store.Queries, st Student, sessionID uint64, now time.Time) (uint64, error) {
	if _, err := q.LockUser(ctx, st.UserID); err != nil {
		return 0, err
	}
	s, err := q.GetSessionForUpdate(ctx, store.GetSessionForUpdateParams{GymID: st.GymID, ID: sessionID})
	if errors.Is(err, sql.ErrNoRows) {
		return 0, errSessionNotFound
	}
	if err != nil {
		return 0, err
	}
	gs, err := q.GetGymStatusShared(ctx, st.GymID)
	if err != nil {
		return 0, err
	}
	if gs == store.GymsStatusSuspended {
		return 0, apperr.ErrGymSuspended
	}
	acc, err := q.GetCalendarSessionAccess(ctx, store.GetCalendarSessionAccessParams{MembershipID: st.MembershipID, GymID: st.GymID, ID: sessionID})
	if err != nil {
		return 0, err
	}
	if acc.ScheduleStatus != store.SchedulesStatusPublished {
		return 0, errSessionNotFound
	}
	if acc.HasAccess == 0 {
		return 0, apperr.Forbidden("no_schedule_access", "no access to this schedule")
	}
	ms, err := q.GetMembershipStatusShared(ctx, store.GetMembershipStatusSharedParams{GymID: st.GymID, ID: st.MembershipID})
	if err != nil {
		return 0, err
	}
	if ms == store.MembershipsStatusHold {
		return 0, apperr.Forbidden("membership_on_hold", "membership is on hold")
	}
	if s.Status != store.SessionsStatusScheduled || !s.StartsAt.After(now) {
		return 0, apperr.Conflict("session_closed", "session started or cancelled")
	}
	if _, err := q.GetActiveBookingForUpdate(ctx, store.GetActiveBookingForUpdateParams{GymID: st.GymID, SessionID: s.ID, MembershipID: st.MembershipID}); err == nil {
		return 0, errAlreadyBooked
	} else if !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	n, err := q.CountBooked(ctx, store.CountBookedParams{GymID: st.GymID, SessionID: s.ID})
	if err != nil {
		return 0, err
	}
	if n >= int64(s.Capacity) {
		return 0, apperr.Conflict("session_full", "no spots left")
	}
	c, err := FindOverlap(ctx, q, st.UserID, s.StartsAt, s.EndsAt, 0)
	if err != nil {
		return 0, err
	}
	if c != nil {
		return 0, apperr.Conflict("booking_overlap", "overlaps another booked class").WithDetails(map[string]any{"conflict_with": c})
	}
	id, err := q.InsertBooking(ctx, store.InsertBookingParams{
		GymID: st.GymID, SessionID: s.ID, MembershipID: st.MembershipID, UserID: st.UserID,
		StartsAt: s.StartsAt, EndsAt: s.EndsAt, CreatedAt: now,
	})
	if database.IsDuplicate(err) {
		return 0, errAlreadyBooked
	}
	if err != nil {
		return 0, err
	}
	return uint64(id), nil
}

// Cancel cancels the student's booking; allowed until the class starts.
func Cancel(ctx context.Context, q *store.Queries, st Student, sessionID uint64, now time.Time) error {
	s, err := q.GetSessionForUpdate(ctx, store.GetSessionForUpdateParams{GymID: st.GymID, ID: sessionID})
	if errors.Is(err, sql.ErrNoRows) {
		return errBookingNotFound
	}
	if err != nil {
		return err
	}
	b, err := q.GetActiveBookingForUpdate(ctx, store.GetActiveBookingForUpdateParams{GymID: st.GymID, SessionID: s.ID, MembershipID: st.MembershipID})
	if errors.Is(err, sql.ErrNoRows) {
		return errBookingNotFound
	}
	if err != nil {
		return err
	}
	if !s.StartsAt.After(now) {
		return apperr.Conflict("session_started", "the class already started")
	}
	return q.CancelBookingRow(ctx, store.CancelBookingRowParams{
		CancelledAt: sql.NullTime{Time: now, Valid: true},
		CancelledBy: sql.NullInt64{Int64: int64(st.UserID), Valid: true},
		GymID:       st.GymID, ID: b.ID,
	})
}

// FindOverlap returns the user's first booked class (any gym) overlapping [start, end), other than booking excludeID.
func FindOverlap(ctx context.Context, q *store.Queries, userID uint64, start, end time.Time, excludeID uint64) (*SessionConflict, error) {
	r, err := q.FindUserOverlap(ctx, store.FindUserOverlapParams{UserID: userID, EndsAt: end, StartsAt: start, ExcludeID: excludeID})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &SessionConflict{SessionID: r.SessionID, ActivityName: r.ActivityName, GymName: r.GymName, StartsAt: r.StartsAt, EndsAt: r.EndsAt}, nil
}

// LockUsers locks user rows in id order (the same order everywhere avoids deadlocks). Skips ids in done
// and adds the locked ones to it.
func LockUsers(ctx context.Context, q *store.Queries, ids []uint64, done map[uint64]bool) error {
	ids = slices.Clone(ids)
	slices.Sort(ids)
	for _, id := range ids {
		if done[id] {
			continue
		}
		if _, err := q.LockUser(ctx, id); err != nil {
			return err
		}
		done[id] = true
	}
	return nil
}

// CheckOverlaps re-checks, after sessions were moved (bookings already updated), that no booked student of
// those sessions now overlaps another booked class. Returns booking_overlap with the students listed.
func CheckOverlaps(ctx context.Context, q *store.Queries, gymID uint64, sessionIDs []uint64) error {
	var out []OverlapConflict
	for _, sid := range sessionIDs {
		bs, err := q.ListSessionBooked(ctx, store.ListSessionBookedParams{GymID: gymID, SessionID: sid})
		if err != nil {
			return err
		}
		for _, b := range bs {
			c, err := FindOverlap(ctx, q, b.UserID, b.StartsAt, b.EndsAt, b.ID)
			if err != nil {
				return err
			}
			if c != nil {
				out = append(out, OverlapConflict{MembershipID: b.MembershipID, FullName: b.FullName, SessionID: sid, StartsAt: b.StartsAt, ConflictWith: *c})
			}
		}
	}
	if len(out) > 0 {
		return apperr.Conflict("booking_overlap", "moved bookings would overlap other classes").WithDetails(map[string]any{"students": out})
	}
	return nil
}

// BookedCounts returns booked counts per session id.
func BookedCounts(ctx context.Context, q *store.Queries, gymID uint64, ids []uint64) (map[uint64]int64, error) {
	m := map[uint64]int64{}
	if len(ids) == 0 {
		return m, nil
	}
	rows, err := q.CountBookedBySessions(ctx, store.CountBookedBySessionsParams{GymID: gymID, Ids: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		m[r.SessionID] = r.N
	}
	return m, nil
}

var (
	errSessionNotFound = apperr.NotFound("session_not_found", "session not found")
	errBookingNotFound = apperr.NotFound("booking_not_found", "booking not found")
	errAlreadyBooked   = apperr.Conflict("already_booked", "already booked")
)

// InTx runs fn in a READ COMMITTED transaction. Booking and timetable changes serialize on row locks (user,
// session, template, schedule), so they need no REPEATABLE READ gap locks, which would make unrelated
// bookings deadlock on their inserts into the same index gap. A transaction chosen as a deadlock victim is
// retried (fn must only touch the database and its own variables).
func InTx(ctx context.Context, db *sql.DB, fn func(q *store.Queries) error) error {
	var err error
	for attempt := 0; attempt < 3; attempt++ {
		if err = inTx(ctx, db, fn); !isDeadlock(err) {
			return err
		}
	}
	return err
}

func isDeadlock(err error) bool {
	var me *mysql.MySQLError
	return errors.As(err, &me) && me.Number == 1213
}

func inTx(ctx context.Context, db *sql.DB, fn func(q *store.Queries) error) (err error) {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return err
	}
	defer func() {
		if p := recover(); p != nil {
			_ = tx.Rollback()
			panic(p)
		}
		if err != nil {
			_ = tx.Rollback()
		}
	}()
	if err = fn(store.New(tx)); err != nil {
		return err
	}
	return tx.Commit()
}
