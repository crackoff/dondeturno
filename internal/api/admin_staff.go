package api

// Admin: staff (admins and teachers), admin only (enforced by the middleware). Rules live in internal/people.

import (
	"context"

	"dondeturno/internal/auth"
	"dondeturno/internal/people"
	"dondeturno/internal/store"
)

func (s *Server) staffDTO(ctx context.Context, p people.Person) StaffMember {
	m := p.Membership
	return StaffMember{
		Id:           int64(m.ID),
		UserId:       int64(m.UserID),
		FullName:     m.FullName,
		Phone:        NonEmpty(p.Phone),
		Email:        NonEmpty(p.Email),
		PhotoUrl:     s.MediaURL(p.PhotoKey),
		Role:         StaffRole(m.Role),
		InvitedAt:    TimePtr(m.InvitedAt),
		FirstLoginAt: TimePtr(m.FirstLoginAt),
		LastLoginAt:  TimePtr(p.LastLoginAt),
		IsMe:         m.UserID == auth.MustUser(ctx).ID,
	}
}

// ListStaff: (GET /admin/{slug}/staff)
func (s *Server) ListStaff(ctx context.Context, _ ListStaffRequestObject) (ListStaffResponseObject, error) {
	list, err := s.people().ListStaff(ctx, auth.MustGym(ctx).GymID())
	if err != nil {
		return nil, err
	}
	out := ListStaff200JSONResponse{Staff: make([]StaffMember, 0, len(list))}
	for _, p := range list {
		out.Staff = append(out.Staff, s.staffDTO(ctx, p))
	}
	return out, nil
}

// CreateStaff: (POST /admin/{slug}/staff)
func (s *Server) CreateStaff(ctx context.Context, req CreateStaffRequestObject) (CreateStaffResponseObject, error) {
	b := req.Body
	e164, err := auth.ParsePhone(string(b.Phone.Country), b.Phone.Phone)
	if err != nil {
		return nil, err
	}
	p, err := s.people().CreateStaff(ctx, peopleActor(ctx), people.NewStaff{FullName: b.FullName, Phone: e164, Role: store.MembershipsRole(b.Role)})
	if err != nil {
		return nil, err
	}
	return CreateStaff201JSONResponse(s.staffDTO(ctx, p)), nil
}

// UpdateStaff: (PATCH /admin/{slug}/staff/{id})
func (s *Server) UpdateStaff(ctx context.Context, req UpdateStaffRequestObject) (UpdateStaffResponseObject, error) {
	ch := people.StaffChange{FullName: req.Body.FullName}
	if req.Body.Role != nil {
		r := store.MembershipsRole(*req.Body.Role)
		ch.Role = &r
	}
	p, err := s.people().UpdateStaff(ctx, peopleActor(ctx), uint64(req.Id), ch)
	if err != nil {
		return nil, err
	}
	return UpdateStaff200JSONResponse(s.staffDTO(ctx, p)), nil
}

// DeleteStaff: (DELETE /admin/{slug}/staff/{id})
func (s *Server) DeleteStaff(ctx context.Context, req DeleteStaffRequestObject) (DeleteStaffResponseObject, error) {
	if err := s.people().DeleteStaff(ctx, peopleActor(ctx), uint64(req.Id)); err != nil {
		return nil, err
	}
	return DeleteStaff204Response{}, nil
}
