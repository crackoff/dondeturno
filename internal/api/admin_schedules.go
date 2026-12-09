package api

// Admin: schedules. Rules live in internal/schedule.

import (
	"context"
	"database/sql"
	"errors"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
)

// scheduleCounts holds class_count and student_count per schedule of a gym.
type scheduleCounts struct{ classes, students map[uint64]int64 }

func (s *Server) loadScheduleCounts(ctx context.Context, gymID uint64) (scheduleCounts, error) {
	q := s.Q()
	c := scheduleCounts{classes: map[uint64]int64{}, students: map[uint64]int64{}}
	tpls, err := q.CountTemplatesBySchedule(ctx, gymID)
	if err != nil {
		return c, err
	}
	for _, r := range tpls {
		c.classes[r.ScheduleID] += r.N
	}
	once, err := q.CountUpcomingOneTimeBySchedule(ctx, store.CountUpcomingOneTimeByScheduleParams{GymID: gymID, StartsAt: s.now()})
	if err != nil {
		return c, err
	}
	for _, r := range once {
		c.classes[r.ScheduleID] += r.N
	}
	st, err := q.CountStudentsBySchedule(ctx, gymID)
	if err != nil {
		return c, err
	}
	for _, r := range st {
		c.students[r.ScheduleID] = r.N
	}
	return c, nil
}

func scheduleDTO(sch store.Schedule, c scheduleCounts) Schedule {
	return Schedule{
		Id: int64(sch.ID), Name: sch.Name, ValidFrom: apiDate(sch.ValidFrom), ValidTo: apiDate(sch.ValidTo),
		Status: ScheduleStatus(sch.Status), PublishedAt: TimePtr(sch.PublishedAt),
		ClassCount: int(c.classes[sch.ID]), StudentCount: int(c.students[sch.ID]),
	}
}

func (s *Server) scheduleResponse(ctx context.Context, sch store.Schedule) (Schedule, error) {
	c, err := s.loadScheduleCounts(ctx, sch.GymID)
	if err != nil {
		return Schedule{}, err
	}
	return scheduleDTO(sch, c), nil
}

// ListSchedules: (GET /admin/{slug}/schedules)
func (s *Server) ListSchedules(ctx context.Context, req ListSchedulesRequestObject) (ListSchedulesResponseObject, error) {
	a := auth.MustGym(ctx)
	rows, err := s.Q().ListSchedules(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	c, err := s.loadScheduleCounts(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	out := ScheduleList{Schedules: make([]Schedule, 0, len(rows))}
	for _, r := range rows {
		out.Schedules = append(out.Schedules, scheduleDTO(r, c))
	}
	return ListSchedules200JSONResponse(out), nil
}

// CreateSchedule: (POST /admin/{slug}/schedules)
func (s *Server) CreateSchedule(ctx context.Context, req CreateScheduleRequestObject) (CreateScheduleResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	from, to := schedule.DateOf(b.ValidFrom.Time), schedule.DateOf(b.ValidTo.Time)
	if to.Before(from) {
		return nil, apperr.BadRequest("date_range_invalid", "valid_to is before valid_from")
	}
	q := s.Q()
	id, err := q.CreateSchedule(ctx, store.CreateScheduleParams{GymID: a.GymID(), Name: b.Name, ValidFrom: from, ValidTo: to})
	if err != nil {
		return nil, err
	}
	sch, err := q.GetSchedule(ctx, store.GetScheduleParams{GymID: a.GymID(), ID: uint64(id)})
	if err != nil {
		return nil, err
	}
	out, err := s.scheduleResponse(ctx, sch)
	if err != nil {
		return nil, err
	}
	return CreateSchedule201JSONResponse(out), nil
}

// UpdateSchedule: (PATCH /admin/{slug}/schedules/{id})
func (s *Server) UpdateSchedule(ctx context.Context, req UpdateScheduleRequestObject) (UpdateScheduleResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	p := schedule.SchedulePatch{Name: b.Name}
	if b.ValidFrom != nil {
		p.ValidFrom = &b.ValidFrom.Time
	}
	if b.ValidTo != nil {
		p.ValidTo = &b.ValidTo.Time
	}
	confirm := req.Params.Confirm != nil && *req.Params.Confirm
	var sch store.Schedule
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		var err error
		sch, err = schedule.UpdateSchedule(ctx, q, a.Gym, uint64(req.Id), p, confirm, actorID(ctx), s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.scheduleResponse(ctx, sch)
	if err != nil {
		return nil, err
	}
	return UpdateSchedule200JSONResponse(out), nil
}

// DeleteSchedule: (DELETE /admin/{slug}/schedules/{id})
func (s *Server) DeleteSchedule(ctx context.Context, req DeleteScheduleRequestObject) (DeleteScheduleResponseObject, error) {
	a := auth.MustGym(ctx)
	confirm := req.Params.Confirm != nil && *req.Params.Confirm
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		return schedule.DeleteSchedule(ctx, q, a.Gym, uint64(req.Id), confirm, s.now())
	})
	if err != nil {
		return nil, err
	}
	return DeleteSchedule204Response{}, nil
}

// PublishSchedule: (POST /admin/{slug}/schedules/{id}/publish)
func (s *Server) PublishSchedule(ctx context.Context, req PublishScheduleRequestObject) (PublishScheduleResponseObject, error) {
	a := auth.MustGym(ctx)
	var sch store.Schedule
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		if _, err := q.GetScheduleForUpdate(ctx, store.GetScheduleForUpdateParams{GymID: a.GymID(), ID: uint64(req.Id)}); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return schedule.ErrScheduleNotFound
			}
			return err
		}
		if err := q.PublishSchedule(ctx, store.PublishScheduleParams{PublishedAt: sql.NullTime{Time: s.now(), Valid: true}, GymID: a.GymID(), ID: uint64(req.Id)}); err != nil {
			return err
		}
		var err error
		sch, err = q.GetSchedule(ctx, store.GetScheduleParams{GymID: a.GymID(), ID: uint64(req.Id)})
		return err
	})
	if err != nil {
		return nil, err
	}
	out, err := s.scheduleResponse(ctx, sch)
	if err != nil {
		return nil, err
	}
	return PublishSchedule200JSONResponse(out), nil
}

// GetScheduleWeek: (GET /admin/{slug}/schedules/{id}/week)
func (s *Server) GetScheduleWeek(ctx context.Context, req GetScheduleWeekRequestObject) (GetScheduleWeekResponseObject, error) {
	a := auth.MustGym(ctx)
	q := s.Q()
	sch, err := q.GetSchedule(ctx, store.GetScheduleParams{GymID: a.GymID(), ID: uint64(req.Id)})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, schedule.ErrScheduleNotFound
	}
	if err != nil {
		return nil, err
	}
	loc, err := schedule.Location(a.Gym.Timezone)
	if err != nil {
		return nil, err
	}
	day := schedule.LocalDate(s.now(), loc)
	if req.Params.Start != nil {
		day = schedule.DateOf(req.Params.Start.Time)
	}
	mon := schedule.Monday(day)
	sun := mon.AddDate(0, 0, 6)
	rows, err := q.ListWeekSessions(ctx, store.ListWeekSessionsParams{
		GymID: a.GymID(), ScheduleID: sch.ID,
		StartsAt: schedule.LocalToUTC(mon, 0, 0, loc), StartsAt_2: schedule.LocalToUTC(mon.AddDate(0, 0, 7), 0, 0, loc),
	})
	if err != nil {
		return nil, err
	}
	v, err := loadSessionView(ctx, q, a.Gym, rows)
	if err != nil {
		return nil, err
	}
	dto, err := s.scheduleResponse(ctx, sch)
	if err != nil {
		return nil, err
	}
	out := ScheduleWeek{Schedule: dto, Start: apiDate(mon), End: apiDate(sun), Timezone: a.Gym.Timezone, Sessions: make([]AdminSession, 0, len(rows))}
	for _, r := range rows {
		out.Sessions = append(out.Sessions, v.dto(r))
	}
	return GetScheduleWeek200JSONResponse(out), nil
}
