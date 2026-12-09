package api

// Admin: weekly templates and concrete sessions. Rules live in internal/schedule.

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"dondeturno/internal/auth"
	"dondeturno/internal/booking"
	"dondeturno/internal/database"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
)

func activityRef(a store.Activity) ActivityRef {
	return ActivityRef{Id: int64(a.ID), Name: a.Name, Color: a.Color}
}

func templateDTO(t store.SessionTemplate, a store.Activity) SessionTemplate {
	return SessionTemplate{
		Id: int64(t.ID), ScheduleId: int64(t.ScheduleID), Activity: activityRef(a), Weekday: int(t.Weekday),
		StartLocal: schedule.HHMM(t.StartLocal), DurationMin: int(t.DurationMin), Capacity: int(t.Capacity),
		ValidFrom: apiDate(t.ValidFrom), ValidTo: apiDate(t.ValidTo),
	}
}

// sessionView has what AdminSession needs besides the row.
type sessionView struct {
	loc        *time.Location
	activities map[uint64]store.Activity
	templates  map[uint64]store.SessionTemplate
	booked     map[uint64]int64
}

func (v *sessionView) dto(s store.Session) AdminSession {
	var tplID *int64
	var tpl *SessionTemplate
	if s.TemplateID.Valid {
		id := s.TemplateID.Int64
		tplID = &id
		if t, ok := v.templates[uint64(id)]; ok {
			d := templateDTO(t, v.activities[t.ActivityID])
			tpl = &d
		}
	}
	return AdminSession{
		Id: int64(s.ID), ScheduleId: int64(s.ScheduleID), TemplateId: tplID, Activity: activityRef(v.activities[s.ActivityID]),
		StartsAt: s.StartsAt, EndsAt: s.EndsAt, LocalDate: apiDate(s.StartsAt.In(v.loc)),
		StartLocal: schedule.LocalClock(s.StartsAt, v.loc), EndLocal: schedule.LocalClock(s.EndsAt, v.loc),
		DurationMin: int(s.EndsAt.Sub(s.StartsAt) / time.Minute), Capacity: int(s.Capacity),
		BookedCount: int(v.booked[s.ID]), Status: SessionStatus(s.Status), CancelReason: StrPtr(s.CancelReason),
		Overridden: s.Overridden, Template: tpl,
	}
}

// loadSessionView loads activities, the given sessions' templates and booked counts.
func loadSessionView(ctx context.Context, q *store.Queries, gym store.Gym, sessions []store.Session) (*sessionView, error) {
	loc, err := schedule.Location(gym.Timezone)
	if err != nil {
		return nil, err
	}
	v := &sessionView{loc: loc, activities: map[uint64]store.Activity{}, templates: map[uint64]store.SessionTemplate{}}
	acts, err := q.ListGymActivities(ctx, gym.ID)
	if err != nil {
		return nil, err
	}
	for _, a := range acts {
		v.activities[a.ID] = a
	}
	ids := make([]uint64, 0, len(sessions))
	for _, s := range sessions {
		ids = append(ids, s.ID)
		if s.TemplateID.Valid {
			tid := uint64(s.TemplateID.Int64)
			if _, ok := v.templates[tid]; ok {
				continue
			}
			t, err := q.GetTemplate(ctx, store.GetTemplateParams{GymID: gym.ID, ID: tid})
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return nil, err
			}
			if err == nil {
				v.templates[tid] = t
			}
		}
	}
	if v.booked, err = booking.BookedCounts(ctx, q, gym.ID, ids); err != nil {
		return nil, err
	}
	return v, nil
}

func (s *Server) adminSession(ctx context.Context, gym store.Gym, sess store.Session) (AdminSession, error) {
	v, err := loadSessionView(ctx, s.Q(), gym, []store.Session{sess})
	if err != nil {
		return AdminSession{}, err
	}
	return v.dto(sess), nil
}

func (s *Server) templateResponse(ctx context.Context, gym store.Gym, t store.SessionTemplate) (SessionTemplate, error) {
	a, err := s.Q().GetActivity(ctx, store.GetActivityParams{GymID: gym.ID, ID: t.ActivityID})
	if err != nil {
		return SessionTemplate{}, err
	}
	return templateDTO(t, a), nil
}

func actorID(ctx context.Context) uint64 { return auth.MustUser(ctx).ID }

// CreateTemplate: (POST /admin/{slug}/templates)
func (s *Server) CreateTemplate(ctx context.Context, req CreateTemplateRequestObject) (CreateTemplateResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	in := schedule.TemplateInput{
		ScheduleID: uint64(b.ScheduleId), ActivityID: uint64(b.ActivityId), Weekday: b.Weekday, StartLocal: b.StartLocal,
		DurationMin: b.DurationMin, Capacity: b.Capacity,
	}
	if b.ValidFrom != nil {
		in.ValidFrom = &b.ValidFrom.Time
	}
	if b.ValidTo != nil {
		in.ValidTo = &b.ValidTo.Time
	}
	var tpl store.SessionTemplate
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var err error
		tpl, err = schedule.CreateTemplate(ctx, q, a.Gym, in, s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.templateResponse(ctx, a.Gym, tpl)
	if err != nil {
		return nil, err
	}
	return CreateTemplate201JSONResponse(out), nil
}

// UpdateTemplate: (PATCH /admin/{slug}/templates/{id})
func (s *Server) UpdateTemplate(ctx context.Context, req UpdateTemplateRequestObject) (UpdateTemplateResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	p := schedule.TemplatePatch{Weekday: b.Weekday, StartLocal: b.StartLocal, DurationMin: b.DurationMin, Capacity: b.Capacity}
	if b.ActivityId != nil {
		id := uint64(*b.ActivityId)
		p.ActivityID = &id
	}
	if b.ValidFrom != nil {
		p.ValidFrom = &b.ValidFrom.Time
	}
	if b.ValidTo != nil {
		p.ValidTo = &b.ValidTo.Time
	}
	confirm := req.Params.Confirm != nil && *req.Params.Confirm
	var tpl store.SessionTemplate
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var err error
		tpl, err = schedule.UpdateTemplate(ctx, q, a.Gym, uint64(req.Id), p, confirm, actorID(ctx), s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.templateResponse(ctx, a.Gym, tpl)
	if err != nil {
		return nil, err
	}
	return UpdateTemplate200JSONResponse(out), nil
}

// DeleteTemplate: (DELETE /admin/{slug}/templates/{id})
func (s *Server) DeleteTemplate(ctx context.Context, req DeleteTemplateRequestObject) (DeleteTemplateResponseObject, error) {
	a := auth.MustGym(ctx)
	confirm := req.Params.Confirm != nil && *req.Params.Confirm
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		return schedule.DeleteTemplate(ctx, q, a.Gym, uint64(req.Id), confirm, actorID(ctx), s.now())
	})
	if err != nil {
		return nil, err
	}
	return DeleteTemplate204Response{}, nil
}

// CreateSession: (POST /admin/{slug}/sessions)
func (s *Server) CreateSession(ctx context.Context, req CreateSessionRequestObject) (CreateSessionResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	in := schedule.SessionInput{
		ScheduleID: uint64(b.ScheduleId), ActivityID: uint64(b.ActivityId), Date: b.Date.Time, StartLocal: b.StartLocal,
		DurationMin: b.DurationMin, Capacity: b.Capacity,
	}
	var sess store.Session
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var err error
		sess, err = schedule.CreateOneTime(ctx, q, a.Gym, in, s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.adminSession(ctx, a.Gym, sess)
	if err != nil {
		return nil, err
	}
	return CreateSession201JSONResponse(out), nil
}

// UpdateSession: (PATCH /admin/{slug}/sessions/{id})
func (s *Server) UpdateSession(ctx context.Context, req UpdateSessionRequestObject) (UpdateSessionResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	p := schedule.SessionPatch{StartLocal: b.StartLocal, DurationMin: b.DurationMin, Capacity: b.Capacity}
	if b.ActivityId != nil {
		id := uint64(*b.ActivityId)
		p.ActivityID = &id
	}
	if b.Date != nil {
		p.Date = &b.Date.Time
	}
	var sess store.Session
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var err error
		sess, err = schedule.UpdateSession(ctx, q, a.Gym, uint64(req.Id), p, s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.adminSession(ctx, a.Gym, sess)
	if err != nil {
		return nil, err
	}
	return UpdateSession200JSONResponse(out), nil
}

// DeleteSession: (DELETE /admin/{slug}/sessions/{id})
func (s *Server) DeleteSession(ctx context.Context, req DeleteSessionRequestObject) (DeleteSessionResponseObject, error) {
	a := auth.MustGym(ctx)
	confirm := req.Params.Confirm != nil && *req.Params.Confirm
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		return schedule.DeleteSession(ctx, q, a.Gym, uint64(req.Id), confirm, actorID(ctx), s.now())
	})
	if err != nil {
		return nil, err
	}
	return DeleteSession204Response{}, nil
}

// CancelSession: (POST /admin/{slug}/sessions/{id}/cancel)
func (s *Server) CancelSession(ctx context.Context, req CancelSessionRequestObject) (CancelSessionResponseObject, error) {
	a := auth.MustGym(ctx)
	reason := ""
	if req.Body != nil && req.Body.Reason != nil {
		reason = *req.Body.Reason
	}
	var sess store.Session
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var err error
		sess, err = schedule.CancelSession(ctx, q, a.Gym, uint64(req.Id), reason, actorID(ctx), s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.adminSession(ctx, a.Gym, sess)
	if err != nil {
		return nil, err
	}
	return CancelSession200JSONResponse(out), nil
}

// GetSessionRoster: (GET /admin/{slug}/sessions/{id}/roster)
func (s *Server) GetSessionRoster(ctx context.Context, req GetSessionRosterRequestObject) (GetSessionRosterResponseObject, error) {
	a := auth.MustGym(ctx)
	q := s.Q()
	sess, err := q.GetSession(ctx, store.GetSessionParams{GymID: a.GymID(), ID: uint64(req.Id)})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, schedule.ErrSessionNotFound
	}
	if err != nil {
		return nil, err
	}
	dto, err := s.adminSession(ctx, a.Gym, sess)
	if err != nil {
		return nil, err
	}
	rows, err := q.ListRoster(ctx, store.ListRosterParams{GymID: a.GymID(), SessionID: sess.ID})
	if err != nil {
		return nil, err
	}
	out := Roster{Session: dto, Students: make([]RosterEntry, 0, len(rows))}
	for _, r := range rows {
		out.Students = append(out.Students, RosterEntry{
			BookingId: int64(r.ID), MembershipId: int64(r.MembershipID), FullName: r.FullName, Phone: r.PhoneE164,
			PhotoUrl: s.MediaURL(r.PhotoKey), BookedAt: r.CreatedAt, MembershipStatus: MembershipStatus(r.MembershipStatus),
		})
	}
	return GetSessionRoster200JSONResponse(out), nil
}
