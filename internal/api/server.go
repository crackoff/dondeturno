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
	"dondeturno/internal/billing"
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
	Media  media.Store // profile photos and school logos (R2, or the local store in development)
	// Billing runs the paid logo (Paddle). Nil → built from Config on use (tests set their own).
	Billing *billing.Service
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

// billing returns the logo subscription service.
func (s *Server) billing() *billing.Service {
	if s.Billing != nil {
		return s.Billing
	}
	b := billing.New(s.DB, s.Config, s.Logger)
	b.Now = s.now
	return b
}

// BuildMe assembles the Me response for a user.
func (s *Server) BuildMe(ctx context.Context, u store.User) (Me, error) {
	rows, err := s.Q().ListMembershipsForUser(ctx, u.ID)
	if err != nil {
		return Me{}, err
	}
	// The logo is optional decoration: if its subscriptions cannot be read, show initials rather than fail
	// (BuildMe also finishes a sign-in whose one-time link is already used).
	subs, err := s.Q().ListGymSubscriptionsForUser(ctx, u.ID)
	if err != nil {
		s.Logger.Error("load logo subscriptions", "user_id", u.ID, "err", err)
		subs = nil
	}
	logos := billing.StatesByGym(subs, s.now())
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
			Gym:      s.GymDTO(r.Gym, logos[r.Gym.ID].Paid),
		})
	}
	return me, nil
}

// GymDTO converts a gym row. logoPaid: the logo subscription is paid, so logo_url is set (when uploaded).
func (s *Server) GymDTO(g store.Gym, logoPaid bool) Gym {
	var logo *string
	if logoPaid {
		logo = s.MediaURL(g.LogoKey)
	}
	return Gym{
		Id:       int64(g.ID),
		Slug:     g.Slug,
		Name:     g.Name,
		Color:    g.Color,
		Country:  Country(g.Country),
		Timezone: g.Timezone,
		Status:   GymStatus(g.Status),
		LogoUrl:  logo,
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
