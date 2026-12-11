package api

// School self-registration and the sign-in options of the school screens. Rules live in internal/signup.

import (
	"context"

	"dondeturno/internal/auth"
	"dondeturno/internal/signup"
)

func (s *Server) signup() *signup.Service {
	return &signup.Service{DB: s.DB, Auth: s.Auth, Now: s.peopleNow}
}

// GetAuthOptions: (GET /auth/options)
func (s *Server) GetAuthOptions(_ context.Context, _ GetAuthOptionsRequestObject) (GetAuthOptionsResponseObject, error) {
	out := GetAuthOptions200JSONResponse{
		Providers: []AuthOptionsProviders{}, EmailLink: s.Auth.EmailLinkEnabled(), SchoolSignup: s.Auth.CaptchaReady(),
	}
	for _, p := range s.Auth.OAuthProviders() {
		out.Providers = append(out.Providers, AuthOptionsProviders(p))
	}
	if s.Config.TurnstileEnabled() {
		key := s.Config.TurnstileSiteKey
		out.TurnstileSiteKey = &key
	}
	return out, nil
}

// AuthEmailLink: (POST /auth/email-link)
func (s *Server) AuthEmailLink(ctx context.Context, req AuthEmailLinkRequestObject) (AuthEmailLinkResponseObject, error) {
	token := ""
	if req.Body.TurnstileToken != nil {
		token = *req.Body.TurnstileToken
	}
	if err := s.Auth.RequestEmailLink(ctx, req.Body.Email, token, auth.RequestInfoFrom(ctx).IP); err != nil {
		return nil, err
	}
	return AuthEmailLink204Response{}, nil
}

// CheckSignupSlug: (GET /signup/slug)
func (s *Server) CheckSignupSlug(ctx context.Context, req CheckSignupSlugRequestObject) (CheckSignupSlugResponseObject, error) {
	p := req.Params
	name, country := "", ""
	if p.Name != nil {
		name = *p.Name
	}
	if p.Country != nil {
		country = string(*p.Country)
	}
	res, err := s.signup().CheckSlug(ctx, auth.MustUser(ctx).ID, p.Slug, name, country)
	if err != nil {
		return nil, err
	}
	return CheckSignupSlug200JSONResponse{Slug: res.Slug, Status: SlugCheckStatus(res.Status), Suggestions: res.Suggestions}, nil
}

// CreateSignupSchool: (POST /signup/schools)
func (s *Server) CreateSignupSchool(ctx context.Context, req CreateSignupSchoolRequestObject) (CreateSignupSchoolResponseObject, error) {
	b := req.Body
	in := signup.NewSchool{Name: b.Name, Slug: b.Slug, Country: string(b.Country), AcceptTerms: b.AcceptTerms}
	if b.Timezone != nil {
		in.Timezone = *b.Timezone
	}
	if b.TurnstileToken != nil {
		in.TurnstileToken = *b.TurnstileToken
	}
	u := *auth.MustUser(ctx)
	if _, err := s.signup().Create(ctx, u, in, auth.RequestInfoFrom(ctx).IP); err != nil {
		return nil, err
	}
	fresh, err := s.Q().GetUserByID(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	me, err := s.BuildMe(ctx, fresh)
	if err != nil {
		return nil, err
	}
	return CreateSignupSchool201JSONResponse(me), nil
}
