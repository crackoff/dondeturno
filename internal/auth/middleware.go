package auth

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"dondeturno/internal/apperr"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// ErrorWriter renders an error response (the HTTP layer provides it).
type ErrorWriter func(w http.ResponseWriter, r *http.Request, err error)

// Cookie builds the dt_session cookie.
func (s *Service) Cookie(token string, expires time.Time) *http.Cookie {
	return &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(time.Until(expires).Seconds()),
		HttpOnly: true,
		Secure:   s.Config.CookieSecure(),
		SameSite: http.SameSiteLaxMode,
	}
}

// ClearCookie builds an expired dt_session cookie.
func (s *Service) ClearCookie() *http.Cookie {
	return &http.Cookie{
		Name: CookieName, Value: "", Path: "/", MaxAge: -1,
		HttpOnly: true, Secure: s.Config.CookieSecure(), SameSite: http.SameSiteLaxMode,
	}
}

// SessionMiddleware resolves the dt_session cookie into the user (if any) and refreshes the sliding expiry.
// It expects RequestInfo in the context (set by the HTTP layer).
func (s *Service) SessionMiddleware(writeErr ErrorWriter) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ri := requestFrom(r)
			c, err := r.Cookie(CookieName)
			if err == nil && c.Value != "" {
				ri.SessionToken = c.Value
				res, err := s.ResolveSession(r.Context(), c.Value)
				if err != nil {
					writeErr(w, r, err)
					return
				}
				if res != nil {
					ri.SessionID = res.SessionID
					u := res.User
					r = r.WithContext(WithUser(r.Context(), &u))
					if res.Refreshed {
						http.SetCookie(w, s.Cookie(c.Value, res.ExpiresAt))
					}
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// AuthorizeMiddleware enforces §8 by path (relative to the API base, e.g. "/admin/{slug}/students"):
//
//	/auth/*            public
//	/billing/config    public (Paddle.js settings for the /pago page)
//	/gyms/{slug}/*     signed in + student membership in that gym (gym not suspended)
//	/admin/{slug}/*    signed in + admin or teacher membership (gym not suspended);
//	                   /students/{id}/hold|unhold, /staff*, /school and /logo* need admin
//	/platform/*        signed in + platform owner
//	anything else      signed in
//
// Unknown gyms and gyms without the needed membership both answer 404 gym_not_found.
func (s *Service) AuthorizeMiddleware(base string, writeErr ErrorWriter) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			p := strings.TrimPrefix(r.URL.Path, base)
			if p == "/auth" || strings.HasPrefix(p, "/auth/") || p == "/billing/config" {
				next.ServeHTTP(w, r)
				return
			}
			u := UserFrom(r.Context())
			if u == nil {
				writeErr(w, r, apperr.ErrUnauthenticated)
				return
			}
			parts := strings.Split(strings.TrimPrefix(p, "/"), "/")
			switch parts[0] {
			case "platform":
				if !u.IsPlatformOwner {
					writeErr(w, r, apperr.ErrForbidden)
					return
				}
			case "gyms", "admin":
				if len(parts) < 2 || parts[1] == "" {
					writeErr(w, r, apperr.ErrNotFound)
					return
				}
				staff := parts[0] == "admin"
				access, err := s.loadGymAccess(r, u.ID, parts[1], staff)
				if err != nil {
					writeErr(w, r, err)
					return
				}
				if staff && adminOnly(parts[2:]) && !access.IsAdmin() {
					writeErr(w, r, apperr.ErrForbidden)
					return
				}
				r = r.WithContext(WithGym(r.Context(), access))
			}
			next.ServeHTTP(w, r)
		})
	}
}

// adminOnly reports whether the rest of an /admin/{slug}/… path needs the admin role.
func adminOnly(rest []string) bool {
	if len(rest) == 0 {
		return false
	}
	switch rest[0] {
	case "staff", "school", "logo":
		return true
	}
	return len(rest) == 3 && rest[0] == "students" && (rest[2] == "hold" || rest[2] == "unhold")
}

func (s *Service) loadGymAccess(r *http.Request, userID uint64, slug string, staff bool) (*GymAccess, error) {
	ctx := r.Context()
	q := store.New(s.DB)
	g, err := q.GetGymBySlug(ctx, slug)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, apperr.ErrGymNotFound
	}
	if err != nil {
		return nil, err
	}
	ms, err := q.ListUserGymMemberships(ctx, store.ListUserGymMembershipsParams{GymID: g.ID, UserID: userID})
	if err != nil {
		return nil, err
	}
	var found *store.Membership
	for i := range ms { // ordered admin, teacher, student
		m := &ms[i]
		if staff && (m.Role == store.MembershipsRoleAdmin || m.Role == store.MembershipsRoleTeacher) ||
			!staff && m.Role == store.MembershipsRoleStudent {
			found = m
			break
		}
	}
	if found == nil {
		return nil, apperr.ErrGymNotFound
	}
	if g.Status == store.GymsStatusSuspended {
		return nil, apperr.ErrGymSuspended
	}
	if !found.FirstLoginAt.Valid {
		now := s.now()
		// An autocommit write on every request until it sticks; a deadlock with a concurrent request (double
		// tap) must not fail the request itself.
		if err := database.RetryDeadlock(ctx, func() error {
			return q.MarkMembershipFirstLogin(ctx, store.MarkMembershipFirstLoginParams{FirstLoginAt: sql.NullTime{Time: now, Valid: true}, ID: found.ID})
		}); err != nil {
			return nil, err
		}
		found.FirstLoginAt = sql.NullTime{Time: now, Valid: true}
	}
	return &GymAccess{Gym: g, Membership: *found}, nil
}
