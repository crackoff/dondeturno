// Package people holds the rules for a gym's students and staff: search, invites, hold, schedule access,
// staff roles and the last-admin guard. Handlers in internal/api stay thin and call a Service.
package people

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Errors (codes listed in api/openapi.yaml).
var (
	ErrStudentNotFound  = apperr.NotFound("student_not_found", "student not found")
	ErrStudentExists    = apperr.Conflict("student_exists", "this phone already is a student of the gym")
	ErrScheduleNotFound = apperr.NotFound("schedule_not_found", "schedule not found")
	ErrStaffNotFound    = apperr.NotFound("staff_not_found", "staff member not found")
	ErrStaffExists      = apperr.Conflict("staff_exists", "this phone already is staff of the gym")
	ErrLastAdmin        = apperr.Conflict("last_admin", "the gym must keep one admin")
)

// Service runs the people rules.
type Service struct {
	DB   *sql.DB
	Auth *auth.Service // IssueInvite and the resend rate limit
	// Now returns the current time (nil → database.Now).
	Now func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC().Truncate(time.Millisecond)
	}
	return database.Now()
}

// Actor is who makes a change, in which gym.
type Actor struct {
	Gym    store.Gym
	UserID uint64
}

// Person is a student or staff membership with what the admin screens show.
type Person struct {
	Membership  store.Membership
	Phone       string
	PhotoKey    sql.NullString
	LastLoginAt sql.NullTime
	// Students only.
	Schedules        []Schedule
	UpcomingBookings int
}

// Schedule is a schedule a student can see.
type Schedule struct {
	ID   uint64
	Name string
}

func nullTime(t time.Time) sql.NullTime { return sql.NullTime{Time: t, Valid: true} }

func nullID(id uint64) sql.NullInt64 { return sql.NullInt64{Int64: int64(id), Valid: id != 0} }

// audit writes one audit_log row.
func audit(ctx context.Context, q *store.Queries, a Actor, action, entity string, id uint64, data map[string]any) error {
	var raw json.RawMessage
	if len(data) > 0 {
		b, err := json.Marshal(data)
		if err != nil {
			return err
		}
		raw = b
	}
	return q.InsertAudit(ctx, store.InsertAuditParams{
		GymID: nullID(a.Gym.ID), ActorUserID: nullID(a.UserID), Action: action, Entity: entity, EntityID: nullID(id), Data: raw,
	})
}

func notFound(err error, e *apperr.Error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return e
	}
	return err
}

// escapeLike escapes LIKE wildcards (MariaDB's default escape character is the backslash).
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// SearchPatterns turns the search box text into LIKE patterns: the name pattern (accent-insensitive through
// the column collation) and two patterns on the digits of the E.164 phone (as typed, and without the local
// leading 0, so "099 123" finds +59899123…). Digit patterns need at least 3 digits; an unused pattern is ""
// (an empty LIKE pattern never matches a phone). An empty search returns an invalid name pattern (no filter).
func SearchPatterns(q string) (name sql.NullString, phone1, phone2 string) {
	q = strings.Join(strings.Fields(q), " ")
	if q == "" {
		return sql.NullString{}, "", ""
	}
	name = sql.NullString{String: "%" + escapeLike(q) + "%", Valid: true}
	var b strings.Builder
	for _, r := range q {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	digits := b.String()
	if len(digits) < 3 {
		return name, "", ""
	}
	phone1 = "%" + digits + "%"
	phone2 = phone1
	if t := strings.TrimLeft(digits, "0"); t != digits && len(t) >= 3 {
		phone2 = "%" + t + "%"
	}
	return name, phone1, phone2
}
