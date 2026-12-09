package api

import (
	"context"

	"dondeturno/internal/auth"
	"dondeturno/internal/store"
)

// AuthRequestLink implements POST /auth/request-link.
func (s *Server) AuthRequestLink(ctx context.Context, req AuthRequestLinkRequestObject) (AuthRequestLinkResponseObject, error) {
	locale := ""
	if req.Body.Locale != nil {
		locale = string(*req.Body.Locale)
	}
	ri := auth.RequestInfoFrom(ctx)
	if err := s.Auth.RequestLink(ctx, string(req.Body.Country), req.Body.Phone, locale, ri.IP); err != nil {
		return nil, err
	}
	return AuthRequestLink204Response{}, nil
}

// AuthRedeem implements POST /auth/redeem.
func (s *Server) AuthRedeem(ctx context.Context, req AuthRedeemRequestObject) (AuthRedeemResponseObject, error) {
	ri := auth.RequestInfoFrom(ctx)
	res, err := s.Auth.Redeem(ctx, req.Body.Code, ri.IP, ri.UserAgent)
	if err != nil {
		return nil, err
	}
	me, err := s.BuildMe(ctx, res.User)
	if err != nil {
		return nil, err
	}
	cookie := s.Auth.Cookie(res.SessionToken, res.ExpiresAt).String()
	return AuthRedeem200JSONResponse{Body: me, Headers: AuthRedeem200ResponseHeaders{SetCookie: &cookie}}, nil
}

// AuthLogout implements POST /auth/logout.
func (s *Server) AuthLogout(ctx context.Context, _ AuthLogoutRequestObject) (AuthLogoutResponseObject, error) {
	if err := s.Auth.Logout(ctx, auth.RequestInfoFrom(ctx).SessionToken); err != nil {
		return nil, err
	}
	cookie := s.Auth.ClearCookie().String()
	return AuthLogout204Response{Headers: AuthLogout204ResponseHeaders{SetCookie: &cookie}}, nil
}

// GetMe implements GET /me.
func (s *Server) GetMe(ctx context.Context, _ GetMeRequestObject) (GetMeResponseObject, error) {
	me, err := s.BuildMe(ctx, *auth.MustUser(ctx))
	if err != nil {
		return nil, err
	}
	return GetMe200JSONResponse(me), nil
}

// UpdateMe implements PATCH /me.
func (s *Server) UpdateMe(ctx context.Context, req UpdateMeRequestObject) (UpdateMeResponseObject, error) {
	u := *auth.MustUser(ctx)
	if req.Body.Locale != nil {
		if err := s.Q().SetUserLocale(ctx, store.SetUserLocaleParams{Locale: store.UsersLocale(*req.Body.Locale), ID: u.ID}); err != nil {
			return nil, err
		}
		u.Locale = store.UsersLocale(*req.Body.Locale)
	}
	me, err := s.BuildMe(ctx, u)
	if err != nil {
		return nil, err
	}
	return UpdateMe200JSONResponse(me), nil
}
