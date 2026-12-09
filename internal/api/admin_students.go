package api

// Admin: students, hold, schedule access. Rules live in internal/people.

import (
	"context"
	"time"

	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/people"
)

// peopleNow is the clock shared with auth (tests move it with apitest's Clock).
func (s *Server) peopleNow() time.Time {
	if s.Auth != nil && s.Auth.Now != nil {
		return s.Auth.Now().UTC().Truncate(time.Millisecond)
	}
	return database.Now()
}

func (s *Server) people() *people.Service {
	return &people.Service{DB: s.DB, Auth: s.Auth, Now: s.peopleNow}
}

func peopleActor(ctx context.Context) people.Actor {
	return people.Actor{Gym: auth.MustGym(ctx).Gym, UserID: auth.MustUser(ctx).ID}
}

func (s *Server) studentDTO(p people.Person) Student {
	m := p.Membership
	scheds := make([]IdName, 0, len(p.Schedules))
	for _, sc := range p.Schedules {
		scheds = append(scheds, IdName{Id: int64(sc.ID), Name: sc.Name})
	}
	return Student{
		Id:               int64(m.ID),
		UserId:           int64(m.UserID),
		FullName:         m.FullName,
		Phone:            p.Phone,
		PhotoUrl:         s.MediaURL(p.PhotoKey),
		Status:           MembershipStatus(m.Status),
		HoldSince:        TimePtr(m.HoldSince),
		Schedules:        scheds,
		UpcomingBookings: p.UpcomingBookings,
		InvitedAt:        TimePtr(m.InvitedAt),
		FirstLoginAt:     TimePtr(m.FirstLoginAt),
		LastLoginAt:      TimePtr(p.LastLoginAt),
	}
}

// ListStudents: (GET /admin/{slug}/students)
func (s *Server) ListStudents(ctx context.Context, req ListStudentsRequestObject) (ListStudentsResponseObject, error) {
	p := req.Params
	f := people.StudentFilter{Limit: 50}
	if p.Q != nil {
		f.Q = *p.Q
	}
	if p.Status != nil {
		f.Status = string(*p.Status)
	}
	if p.ScheduleId != nil && *p.ScheduleId > 0 {
		f.ScheduleID = uint64(*p.ScheduleId)
	}
	if p.Limit != nil {
		f.Limit = *p.Limit
	}
	if p.Offset != nil {
		f.Offset = *p.Offset
	}
	list, total, counts, err := s.people().ListStudents(ctx, auth.MustGym(ctx).GymID(), f)
	if err != nil {
		return nil, err
	}
	out := ListStudents200JSONResponse{Students: make([]Student, 0, len(list)), Total: total}
	out.Counts.All, out.Counts.Active, out.Counts.Hold = counts.All, counts.Active, counts.Hold
	for _, st := range list {
		out.Students = append(out.Students, s.studentDTO(st))
	}
	return out, nil
}

// CreateStudent: (POST /admin/{slug}/students)
func (s *Server) CreateStudent(ctx context.Context, req CreateStudentRequestObject) (CreateStudentResponseObject, error) {
	b := req.Body
	e164, err := auth.ParsePhone(string(b.Phone.Country), b.Phone.Phone)
	if err != nil {
		return nil, err
	}
	st, err := s.people().CreateStudent(ctx, peopleActor(ctx), people.NewStudent{FullName: b.FullName, Phone: e164, ScheduleIDs: b.ScheduleIds})
	if err != nil {
		return nil, err
	}
	return CreateStudent201JSONResponse(s.studentDTO(st)), nil
}

// UpdateStudent: (PATCH /admin/{slug}/students/{id})
func (s *Server) UpdateStudent(ctx context.Context, req UpdateStudentRequestObject) (UpdateStudentResponseObject, error) {
	ch := people.StudentChange{FullName: req.Body.FullName}
	if ph := req.Body.Phone; ph != nil {
		e164, err := auth.ParsePhone(string(ph.Country), ph.Phone)
		if err != nil {
			return nil, err
		}
		ch.Phone = &e164
	}
	st, err := s.people().UpdateStudent(ctx, peopleActor(ctx), uint64(req.Id), ch)
	if err != nil {
		return nil, err
	}
	return UpdateStudent200JSONResponse(s.studentDTO(st)), nil
}

// HoldStudent: (POST /admin/{slug}/students/{id}/hold) — admin only (enforced by the middleware).
func (s *Server) HoldStudent(ctx context.Context, req HoldStudentRequestObject) (HoldStudentResponseObject, error) {
	cancel := req.Body != nil && req.Body.CancelFutureBookings != nil && *req.Body.CancelFutureBookings
	st, _, err := s.people().Hold(ctx, peopleActor(ctx), uint64(req.Id), cancel)
	if err != nil {
		return nil, err
	}
	return HoldStudent200JSONResponse(s.studentDTO(st)), nil
}

// UnholdStudent: (POST /admin/{slug}/students/{id}/unhold) — admin only (enforced by the middleware).
func (s *Server) UnholdStudent(ctx context.Context, req UnholdStudentRequestObject) (UnholdStudentResponseObject, error) {
	st, err := s.people().Unhold(ctx, peopleActor(ctx), uint64(req.Id))
	if err != nil {
		return nil, err
	}
	return UnholdStudent200JSONResponse(s.studentDTO(st)), nil
}

// ResendStudentLink: (POST /admin/{slug}/students/{id}/resend-link)
func (s *Server) ResendStudentLink(ctx context.Context, req ResendStudentLinkRequestObject) (ResendStudentLinkResponseObject, error) {
	if err := s.people().ResendLink(ctx, peopleActor(ctx), uint64(req.Id)); err != nil {
		return nil, err
	}
	return ResendStudentLink204Response{}, nil
}

// SetStudentSchedules: (PUT /admin/{slug}/students/{id}/schedules)
func (s *Server) SetStudentSchedules(ctx context.Context, req SetStudentSchedulesRequestObject) (SetStudentSchedulesResponseObject, error) {
	st, err := s.people().SetSchedules(ctx, peopleActor(ctx), uint64(req.Id), req.Body.ScheduleIds)
	if err != nil {
		return nil, err
	}
	return SetStudentSchedules200JSONResponse(s.studentDTO(st)), nil
}
