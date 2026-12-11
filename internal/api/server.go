// Package api holds the generated OpenAPI server (gen.go) and the thin handlers.
//
// Handlers are methods on *Server, one file per area (auth.go, student.go, admin_*.go, platform.go,
// me_photo.go). Return domain errors as *apperr.Error (rendered as {"error":{…}} with its status);
// any other error becomes 500. Gym handlers take the gym only from auth.MustGym(ctx).
package api

import (
	"context"
	"database/sql"
	"log/slog"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/config"
	"dondeturno/internal/jobs"
	"dondeturno/internal/media"
	"dondeturno/internal/store"
)

// Server implements StrictServerInterface.
type Server struct {
	Config config.Config
	DB     *sql.DB
	Auth   *auth.Service
	Jobs   *jobs.Runner // may be nil (tests, jobs disabled)
	Alert  alert.Notifier
	Logger *slog.Logger
	Media  media.Store // profile photos (R2, or the local store in development)
}

var _ StrictServerInterface = (*Server)(nil)

// errNotImplemented is returned by handlers that phase 2 still has to write.
var errNotImplemented = apperr.ErrNotImplemented

// Q returns sqlc queries on the pool.
func (s *Server) Q() *store.Queries { return store.New(s.DB) }

// MediaURL turns an R2 key into a public URL, or nil.
func (s *Server) MediaURL(key sql.NullString) *string {
	if !key.Valid || key.String == "" {
		return nil
	}
	u := s.Config.MediaURL + "/" + key.String
	return &u
}

// BuildMe assembles the Me response for a user.
func (s *Server) BuildMe(ctx context.Context, u store.User) (Me, error) {
	rows, err := s.Q().ListMembershipsForUser(ctx, u.ID)
	if err != nil {
		return Me{}, err
	}
	me := Me{
		User: MeUser{
			Id:              int64(u.ID),
			Phone:           StrPtr(u.PhoneE164),
			Email:           StrPtr(u.Email),
			EmailVerified:   u.Email.Valid && u.EmailVerifiedAt.Valid,
			PhotoUrl:        s.MediaURL(u.PhotoKey),
			Locale:          Locale(u.Locale),
			IsPlatformOwner: u.IsPlatformOwner,
		},
		Memberships: make([]Membership, 0, len(rows)),
	}
	for _, r := range rows {
		me.Memberships = append(me.Memberships, Membership{
			Id:       int64(r.Membership.ID),
			Role:     Role(r.Membership.Role),
			Status:   MembershipStatus(r.Membership.Status),
			FullName: r.Membership.FullName,
			Gym:      s.GymDTO(r.Gym),
		})
	}
	return me, nil
}

// GymDTO converts a gym row.
func (s *Server) GymDTO(g store.Gym) Gym {
	return Gym{
		Id:       int64(g.ID),
		Slug:     g.Slug,
		Name:     g.Name,
		Color:    g.Color,
		Country:  Country(g.Country),
		Timezone: g.Timezone,
		Status:   GymStatus(g.Status),
		LogoUrl:  s.MediaURL(g.LogoKey),
	}
}

// TimePtr returns nil for NULL times.
func TimePtr(t sql.NullTime) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time
	return &v
}

// NonEmpty returns nil for "".
func NonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// StrPtr returns nil for NULL strings.
func StrPtr(s sql.NullString) *string {
	if !s.Valid {
		return nil
	}
	v := s.String
	return &v
}
