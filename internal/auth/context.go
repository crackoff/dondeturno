package auth

import (
	"context"
	"net/http"

	"dondeturno/internal/store"
)

type ctxKey int

const (
	keyRequest ctxKey = iota
	keyUser
	keyGym
)

// RequestInfo is per-request data handlers need but strict handlers cannot read from *http.Request.
type RequestInfo struct {
	IP           string
	UserAgent    string
	SessionToken string // raw dt_session cookie value, "" if none
	SessionID    uint64 // resolved auth_sessions.id, 0 if none
}

// User is the signed-in user.
type User = store.User

// GymAccess is the authorized membership for /gyms/{slug} or /admin/{slug}.
// Handlers must take gym_id only from here, never from the request.
type GymAccess struct {
	Gym        store.Gym
	Membership store.Membership
}

// GymID of the authorized gym.
func (a *GymAccess) GymID() uint64 { return a.Gym.ID }

// MembershipID of the caller in that gym.
func (a *GymAccess) MembershipID() uint64 { return a.Membership.ID }

// IsAdmin reports whether the caller is an admin (not a teacher) of the gym.
func (a *GymAccess) IsAdmin() bool { return a.Membership.Role == store.MembershipsRoleAdmin }

// WithRequestInfo stores request info in ctx.
func WithRequestInfo(ctx context.Context, ri *RequestInfo) context.Context {
	return context.WithValue(ctx, keyRequest, ri)
}

// RequestInfoFrom returns the request info (never nil).
func RequestInfoFrom(ctx context.Context) *RequestInfo {
	if ri, ok := ctx.Value(keyRequest).(*RequestInfo); ok {
		return ri
	}
	return &RequestInfo{}
}

// WithUser stores the signed-in user in ctx.
func WithUser(ctx context.Context, u *User) context.Context {
	return context.WithValue(ctx, keyUser, u)
}

// UserFrom returns the signed-in user or nil.
func UserFrom(ctx context.Context) *User {
	u, _ := ctx.Value(keyUser).(*User)
	return u
}

// WithGym stores the authorized gym access in ctx.
func WithGym(ctx context.Context, a *GymAccess) context.Context {
	return context.WithValue(ctx, keyGym, a)
}

// GymFrom returns the authorized gym access or nil (only set under /gyms/{slug} and /admin/{slug}).
func GymFrom(ctx context.Context) *GymAccess {
	a, _ := ctx.Value(keyGym).(*GymAccess)
	return a
}

// MustGym returns the gym access and panics if the middleware did not set it (programming error).
func MustGym(ctx context.Context) *GymAccess {
	a := GymFrom(ctx)
	if a == nil {
		panic("auth.MustGym: no gym access in context (route not under /gyms/{slug} or /admin/{slug}?)")
	}
	return a
}

// MustUser returns the signed-in user and panics if missing (only for routes behind the auth middleware).
func MustUser(ctx context.Context) *User {
	u := UserFrom(ctx)
	if u == nil {
		panic("auth.MustUser: no user in context")
	}
	return u
}

// requestFrom is a helper for middleware.
func requestFrom(r *http.Request) *RequestInfo { return RequestInfoFrom(r.Context()) }
