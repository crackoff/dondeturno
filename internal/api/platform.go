package api

// Platform owner: gyms (owner only, enforced by the middleware). Rules live in internal/platform.

import (
	"context"

	"dondeturno/internal/auth"
	"dondeturno/internal/billing"
	"dondeturno/internal/platform"
	"dondeturno/internal/store"
)

func (s *Server) platform() *platform.Service {
	return &platform.Service{DB: s.DB, Auth: s.Auth, Now: s.peopleNow}
}

func (s *Server) platformGymDTO(g platform.Gym, logo billing.LogoState) PlatformGym {
	admins := make([]PlatformGymAdmin, 0, len(g.Admins))
	for _, a := range g.Admins {
		admins = append(admins, PlatformGymAdmin{MembershipId: int64(a.MembershipID), FullName: a.FullName, Phone: NonEmpty(a.Phone), Email: NonEmpty(a.Email), FirstLoginAt: TimePtr(a.FirstLoginAt)})
	}
	return PlatformGym{
		Id:            int64(g.Gym.ID),
		Slug:          g.Gym.Slug,
		Name:          g.Gym.Name,
		Color:         g.Gym.Color,
		Country:       Country(g.Gym.Country),
		Timezone:      g.Gym.Timezone,
		Status:        GymStatus(g.Gym.Status),
		Origin:        GymOrigin(g.Gym.Origin),
		LogoUrl:       s.GymDTO(g.Gym, logo.Paid).LogoUrl,
		Logo:          platformLogoDTO(logo),
		CreatedAt:     g.Gym.CreatedAt,
		Admins:        admins,
		StudentCount:  g.StudentCount,
		ScheduleCount: g.ScheduleCount,
	}
}

// platformLogoDTO is the Logo column: "Paid · until …", "Lapsed · since …" or "—".
func platformLogoDTO(l billing.LogoState) PlatformGymLogo {
	switch {
	case l.Paid:
		return PlatformGymLogo{State: LogoStateActive, PaidUntil: TimePtr(l.PaidUntil)}
	case l.Lapsed():
		return PlatformGymLogo{State: LogoStateLapsed, LapsedAt: TimePtr(l.LapsedAt)}
	}
	return PlatformGymLogo{State: LogoStateNone}
}

// onePlatformGym converts one gym with its logo subscription state. The change is already saved when this
// runs, so a failed logo read shows the gym without a logo instead of reporting the change as failed; the page
// reloads the whole list right after (strict, so a wrong logo column is replaced or an error shown).
func (s *Server) onePlatformGym(ctx context.Context, g platform.Gym) (PlatformGym, error) {
	logo, err := s.billing().State(ctx, g.Gym.ID)
	if err != nil {
		s.Logger.Error("load logo state", "gym_id", g.Gym.ID, "err", err)
		logo = billing.LogoState{}
	}
	return s.platformGymDTO(g, logo), nil
}

// ListPlatformGyms: (GET /platform/gyms)
func (s *Server) ListPlatformGyms(ctx context.Context, _ ListPlatformGymsRequestObject) (ListPlatformGymsResponseObject, error) {
	list, err := s.platform().List(ctx)
	if err != nil {
		return nil, err
	}
	// Strict: a list showing every gym as "no logo" would mislead the paid/lapsed filters; an error can be retried.
	subs, err := s.Q().ListAllGymSubscriptions(ctx)
	if err != nil {
		return nil, err
	}
	logos := billing.StatesByGym(subs, s.now())
	out := ListPlatformGyms200JSONResponse{Gyms: make([]PlatformGym, 0, len(list))}
	for _, g := range list {
		out.Gyms = append(out.Gyms, s.platformGymDTO(g, logos[g.Gym.ID]))
	}
	return out, nil
}

// CreatePlatformGym: (POST /platform/gyms)
func (s *Server) CreatePlatformGym(ctx context.Context, req CreatePlatformGymRequestObject) (CreatePlatformGymResponseObject, error) {
	b := req.Body
	e164, err := auth.ParsePhone(string(b.Admin.Phone.Country), b.Admin.Phone.Phone)
	if err != nil {
		return nil, err
	}
	in := platform.NewGym{Slug: b.Slug, Name: b.Name, Country: string(b.Country), Timezone: b.Timezone, AdminPhone: e164}
	if b.Color != nil {
		in.Color = *b.Color
	}
	if b.Admin.FullName != nil {
		in.AdminName = *b.Admin.FullName
	}
	g, err := s.platform().Create(ctx, auth.MustUser(ctx).ID, in)
	if err != nil {
		return nil, err
	}
	dto, err := s.onePlatformGym(ctx, g)
	if err != nil {
		return nil, err
	}
	return CreatePlatformGym201JSONResponse(dto), nil
}

// UpdatePlatformGym: (PATCH /platform/gyms/{id})
func (s *Server) UpdatePlatformGym(ctx context.Context, req UpdatePlatformGymRequestObject) (UpdatePlatformGymResponseObject, error) {
	b := req.Body
	ch := platform.GymChange{Slug: b.Slug, Name: b.Name, Timezone: b.Timezone, Color: b.Color}
	if b.Country != nil {
		c := string(*b.Country)
		ch.Country = &c
	}
	g, err := s.platform().Update(ctx, auth.MustUser(ctx).ID, uint64(req.Id), ch)
	if err != nil {
		return nil, err
	}
	dto, err := s.onePlatformGym(ctx, g)
	if err != nil {
		return nil, err
	}
	return UpdatePlatformGym200JSONResponse(dto), nil
}

// SuspendPlatformGym: (POST /platform/gyms/{id}/suspend)
func (s *Server) SuspendPlatformGym(ctx context.Context, req SuspendPlatformGymRequestObject) (SuspendPlatformGymResponseObject, error) {
	g, err := s.platform().SetStatus(ctx, auth.MustUser(ctx).ID, uint64(req.Id), store.GymsStatusSuspended)
	if err != nil {
		return nil, err
	}
	dto, err := s.onePlatformGym(ctx, g)
	if err != nil {
		return nil, err
	}
	return SuspendPlatformGym200JSONResponse(dto), nil
}

// ResumePlatformGym: (POST /platform/gyms/{id}/resume)
func (s *Server) ResumePlatformGym(ctx context.Context, req ResumePlatformGymRequestObject) (ResumePlatformGymResponseObject, error) {
	g, err := s.platform().SetStatus(ctx, auth.MustUser(ctx).ID, uint64(req.Id), store.GymsStatusActive)
	if err != nil {
		return nil, err
	}
	dto, err := s.onePlatformGym(ctx, g)
	if err != nil {
		return nil, err
	}
	return ResumePlatformGym200JSONResponse(dto), nil
}
