package api

// School screen (admin only, enforced by the middleware): school data and the paid logo. Subscription rules live
// in internal/billing; the data edit reuses internal/platform's gym rules.

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/billing"
	"dondeturno/internal/media"
	"dondeturno/internal/platform"
	"dondeturno/internal/store"
)

var (
	errLogoNotPaid  = apperr.Conflict("logo_not_paid", "the school logo is not paid")
	errLogoInvalid  = apperr.BadRequest("logo_invalid", "send one JPEG or PNG image in the multipart field \"logo\"")
	errLogoTooLarge = apperr.New(http.StatusRequestEntityTooLarge, "logo_too_large", "logo larger than 1 MB")

	errTimezoneHasClasses = apperr.Conflict("timezone_has_classes", "the time zone cannot change while classes are scheduled ahead")
)

// GetBillingConfig: (GET /billing/config) — public.
func (s *Server) GetBillingConfig(_ context.Context, _ GetBillingConfigRequestObject) (GetBillingConfigResponseObject, error) {
	out := GetBillingConfig200JSONResponse{Environment: BillingConfigEnvironment(s.Config.PaddleEnv)}
	if s.Config.PaddleCheckout() {
		out.Enabled = true
		out.ClientToken = &s.Config.PaddleClientToken
		out.PriceId = &s.Config.PaddlePriceID
	}
	return out, nil
}

// PaddleWebhook handles POST /webhooks/paddle (mounted outside the API: no session, no CSRF check; the
// Paddle-Signature header authenticates it).
func (s *Server) PaddleWebhook(w http.ResponseWriter, r *http.Request) { s.billing().ServeHTTP(w, r) }

// school builds the School response for the current gym (reloaded, so it reflects changes in this request).
func (s *Server) school(ctx context.Context, gymID uint64) (School, error) {
	return s.schoolTolerant(ctx, gymID, "")
}

// schoolTolerant is school, used after a change is saved. When the school's stored link differs from addressSlug
// (the link the request came in on), the old address no longer finds it, so a failed logo state read is logged
// and shown as no logo instead of hiding the saved change; the browser then loads the new address. With an empty
// addressSlug, or the same link, the read stays strict.
func (s *Server) schoolTolerant(ctx context.Context, gymID uint64, addressSlug string) (School, error) {
	g, err := s.Q().GetGymByID(ctx, gymID)
	if errors.Is(err, sql.ErrNoRows) {
		return School{}, apperr.ErrGymNotFound
	}
	if err != nil {
		return School{}, err
	}
	tolerant := addressSlug != "" && g.Slug != addressSlug
	st, err := s.billing().State(ctx, g.ID)
	if err != nil && !tolerant {
		return School{}, err
	}
	if err != nil {
		s.Logger.Error("load logo state", "gym_id", g.ID, "err", err)
		st = billing.LogoState{}
	}
	logo := SchoolLogo{
		State:             LogoStateNone,
		ImageUrl:          s.MediaURL(g.LogoKey),
		CancelAtPeriodEnd: st.Paid && st.CancelAtPeriodEnd,
		PastDue:           st.Paid && st.Status == billing.StatusPastDue,
	}
	switch {
	case st.Paid:
		logo.State, logo.PaidUntil = LogoStateActive, TimePtr(st.PaidUntil)
	case st.Lapsed():
		logo.State, logo.LapsedAt = LogoStateLapsed, TimePtr(st.LapsedAt)
	}
	out := School{Gym: s.GymDTO(g, st.Paid), Logo: logo}
	if s.Config.PaddleCheckout() {
		u := auth.MustUser(ctx)
		out.Checkout = &SchoolCheckout{CustomData: s.billing().CheckoutData(g.ID, u.ID)}
		// A verified email (Google or email-link sign-in) prefills the checkout; otherwise Paddle asks for it.
		if u.Email.Valid && u.EmailVerifiedAt.Valid {
			out.Checkout.Email = &u.Email.String
		}
	}
	return out, nil
}

// GetSchool: (GET /admin/{slug}/school)
func (s *Server) GetSchool(ctx context.Context, _ GetSchoolRequestObject) (GetSchoolResponseObject, error) {
	out, err := s.school(ctx, auth.MustGym(ctx).GymID())
	if err != nil {
		return nil, err
	}
	return GetSchool200JSONResponse(out), nil
}

// UpdateSchool: (PATCH /admin/{slug}/school)
func (s *Server) UpdateSchool(ctx context.Context, req UpdateSchoolRequestObject) (UpdateSchoolResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	if err := s.checkTimezoneChange(ctx, a.GymID(), b.Timezone); err != nil {
		return nil, err
	}
	ch := platform.GymChange{Slug: b.Slug, Name: b.Name, Timezone: b.Timezone, Color: b.Color}
	if b.Country != nil {
		c := string(*b.Country)
		ch.Country = &c
	}
	if _, err := s.platform().Update(ctx, auth.MustUser(ctx).ID, a.GymID(), ch); err != nil {
		return nil, err
	}
	// Saved. Compared with the stored link (another admin may have renamed it meanwhile), not with this body.
	out, err := s.schoolTolerant(ctx, a.GymID(), a.Gym.Slug)
	if err != nil {
		return nil, err
	}
	return UpdateSchool200JSONResponse(out), nil
}

// checkTimezoneChange refuses a new time zone while the gym has classes to come: they are stored in UTC, so
// they would move off the local time their weekly class says.
func (s *Server) checkTimezoneChange(ctx context.Context, gymID uint64, tz *string) error {
	if tz == nil {
		return nil
	}
	g, err := s.Q().GetGymByID(ctx, gymID)
	if err != nil {
		return err
	}
	if *tz == g.Timezone {
		return nil
	}
	n, err := s.Q().CountGymFutureSessions(ctx, store.CountGymFutureSessionsParams{GymID: gymID, StartsAt: s.now()})
	if err != nil {
		return err
	}
	if n > 0 {
		return errTimezoneHasClasses
	}
	return nil
}

// PutSchoolLogo: (PUT /admin/{slug}/logo) — same checks and normalizing as PUT /me/photo.
func (s *Server) PutSchoolLogo(ctx context.Context, req PutSchoolLogoRequestObject) (PutSchoolLogoResponseObject, error) {
	a := auth.MustGym(ctx)
	if s.Media == nil {
		return nil, errors.New("media store not configured")
	}
	st, err := s.billing().State(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	if !st.Paid {
		return nil, errLogoNotPaid
	}
	if req.Body == nil {
		return nil, errLogoInvalid
	}
	raw, err := readImageField(req.Body, "logo", errLogoInvalid, errLogoTooLarge)
	if err != nil {
		return nil, err
	}
	jpg, err := media.ProcessPhoto(raw)
	if errors.Is(err, media.ErrInvalid) {
		return nil, errLogoInvalid
	}
	if err != nil {
		return nil, err
	}
	key := media.NewKey("l", ".jpg")
	if err := s.Media.Put(ctx, key, jpg, "image/jpeg"); err != nil {
		return nil, err
	}
	if err := s.Q().SetGymLogoKey(ctx, store.SetGymLogoKeyParams{LogoKey: sql.NullString{String: key, Valid: true}, ID: a.GymID()}); err != nil {
		s.deletePhoto(key)
		return nil, err
	}
	if old := a.Gym.LogoKey; old.Valid && old.String != "" && old.String != key {
		s.deletePhoto(old.String)
	}
	out, err := s.school(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	return PutSchoolLogo200JSONResponse(out), nil
}

// DeleteSchoolLogo: (DELETE /admin/{slug}/logo) — allowed paid or not ("Quitar", "borrala").
func (s *Server) DeleteSchoolLogo(ctx context.Context, _ DeleteSchoolLogoRequestObject) (DeleteSchoolLogoResponseObject, error) {
	a := auth.MustGym(ctx)
	if old := a.Gym.LogoKey; old.Valid {
		if err := s.Q().SetGymLogoKey(ctx, store.SetGymLogoKeyParams{ID: a.GymID()}); err != nil {
			return nil, err
		}
		if old.String != "" {
			s.deletePhoto(old.String)
		}
	}
	out, err := s.school(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	return DeleteSchoolLogo200JSONResponse(out), nil
}

// CreateLogoPortalSession: (POST /admin/{slug}/logo/portal)
func (s *Server) CreateLogoPortalSession(ctx context.Context, _ CreateLogoPortalSessionRequestObject) (CreateLogoPortalSessionResponseObject, error) {
	u, err := s.billing().PortalURL(ctx, auth.MustGym(ctx).GymID())
	if err != nil {
		return nil, err
	}
	return CreateLogoPortalSession200JSONResponse{Url: u}, nil
}

// CancelLogoRenewal: (POST /admin/{slug}/logo/cancel)
func (s *Server) CancelLogoRenewal(ctx context.Context, _ CancelLogoRenewalRequestObject) (CancelLogoRenewalResponseObject, error) {
	a := auth.MustGym(ctx)
	if _, err := s.billing().Cancel(ctx, a.GymID(), auth.MustUser(ctx).ID); err != nil {
		return nil, err
	}
	out, err := s.school(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	return CancelLogoRenewal200JSONResponse(out), nil
}
