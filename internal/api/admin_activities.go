package api

// Admin: activity types.

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/schedule"
	"dondeturno/internal/store"
)

// activityUsage returns, per activity, the schedules with a weekly or upcoming class of it ("Se usa en").
func (s *Server) activityUsage(ctx context.Context, gymID uint64) (map[uint64][]IdName, error) {
	q := s.Q()
	out := map[uint64][]IdName{}
	seen := map[[2]uint64]bool{}
	add := func(act, sch uint64, name string) {
		if k := [2]uint64{act, sch}; !seen[k] {
			seen[k] = true
			out[act] = append(out[act], IdName{Id: int64(sch), Name: name})
		}
	}
	tpl, err := q.ListTemplateActivityUsage(ctx, gymID)
	if err != nil {
		return nil, err
	}
	for _, r := range tpl {
		add(r.ActivityID, r.ScheduleID, r.ScheduleName)
	}
	up, err := q.ListUpcomingActivityUsage(ctx, store.ListUpcomingActivityUsageParams{GymID: gymID, StartsAt: s.now()})
	if err != nil {
		return nil, err
	}
	for _, r := range up {
		add(r.ActivityID, r.ScheduleID, r.ScheduleName)
	}
	return out, nil
}

func activityDTO(a store.Activity, usage map[uint64][]IdName) Activity {
	used := usage[a.ID]
	if used == nil {
		used = []IdName{}
	}
	return Activity{
		Id: int64(a.ID), Name: a.Name, Color: a.Color, DefaultDurationMin: int(a.DefaultDurationMin),
		DefaultCapacity: int(a.DefaultCapacity), Active: a.Active, UsedIn: used,
	}
}

func (s *Server) activityResponse(ctx context.Context, gymID, id uint64) (Activity, error) {
	act, err := s.Q().GetActivity(ctx, store.GetActivityParams{GymID: gymID, ID: id})
	if err != nil {
		return Activity{}, err
	}
	usage, err := s.activityUsage(ctx, gymID)
	if err != nil {
		return Activity{}, err
	}
	return activityDTO(act, usage), nil
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// ListActivities: (GET /admin/{slug}/activities)
func (s *Server) ListActivities(ctx context.Context, req ListActivitiesRequestObject) (ListActivitiesResponseObject, error) {
	a := auth.MustGym(ctx)
	pattern := "%"
	if req.Params.Q != nil {
		if t := strings.TrimSpace(*req.Params.Q); t != "" {
			pattern = "%" + likeEscaper.Replace(t) + "%"
		}
	}
	var active sql.NullBool
	if req.Params.Active != nil {
		active = sql.NullBool{Bool: *req.Params.Active, Valid: true}
	}
	rows, err := s.Q().ListActivities(ctx, store.ListActivitiesParams{GymID: a.GymID(), Active: active, Pattern: pattern})
	if err != nil {
		return nil, err
	}
	usage, err := s.activityUsage(ctx, a.GymID())
	if err != nil {
		return nil, err
	}
	out := ActivityList{Activities: make([]Activity, 0, len(rows))}
	for _, r := range rows {
		out.Activities = append(out.Activities, activityDTO(r, usage))
	}
	return ListActivities200JSONResponse(out), nil
}

// CreateActivity: (POST /admin/{slug}/activities)
func (s *Server) CreateActivity(ctx context.Context, req CreateActivityRequestObject) (CreateActivityResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	id, err := s.Q().CreateActivity(ctx, store.CreateActivityParams{
		GymID: a.GymID(), Name: strings.TrimSpace(b.Name), Color: strings.ToUpper(b.Color),
		DefaultDurationMin: uint16(b.DefaultDurationMin), DefaultCapacity: uint16(b.DefaultCapacity),
	})
	if err != nil {
		return nil, err
	}
	out, err := s.activityResponse(ctx, a.GymID(), uint64(id))
	if err != nil {
		return nil, err
	}
	return CreateActivity201JSONResponse(out), nil
}

// UpdateActivity: (PATCH /admin/{slug}/activities/{id})
func (s *Server) UpdateActivity(ctx context.Context, req UpdateActivityRequestObject) (UpdateActivityResponseObject, error) {
	a := auth.MustGym(ctx)
	b := req.Body
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		act, err := q.GetActivityForUpdate(ctx, store.GetActivityForUpdateParams{GymID: a.GymID(), ID: uint64(req.Id)})
		if errors.Is(err, sql.ErrNoRows) {
			return schedule.ErrActivityNotFound
		}
		if err != nil {
			return err
		}
		if b.Name != nil {
			act.Name = strings.TrimSpace(*b.Name)
		}
		if b.Color != nil {
			act.Color = strings.ToUpper(*b.Color)
		}
		if b.DefaultDurationMin != nil {
			act.DefaultDurationMin = uint16(*b.DefaultDurationMin)
		}
		if b.DefaultCapacity != nil {
			act.DefaultCapacity = uint16(*b.DefaultCapacity)
		}
		if b.Active != nil {
			act.Active = *b.Active
		}
		return q.UpdateActivity(ctx, store.UpdateActivityParams{
			Name: act.Name, Color: act.Color, DefaultDurationMin: act.DefaultDurationMin, DefaultCapacity: act.DefaultCapacity,
			Active: act.Active, GymID: a.GymID(), ID: act.ID,
		})
	})
	if err != nil {
		return nil, err
	}
	out, err := s.activityResponse(ctx, a.GymID(), uint64(req.Id))
	if err != nil {
		return nil, err
	}
	return UpdateActivity200JSONResponse(out), nil
}

// DeleteActivity: (DELETE /admin/{slug}/activities/{id})
func (s *Server) DeleteActivity(ctx context.Context, req DeleteActivityRequestObject) (DeleteActivityResponseObject, error) {
	a := auth.MustGym(ctx)
	confirm := req.Params.Confirm != nil && *req.Params.Confirm
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		_, err := schedule.DeleteActivity(ctx, q, a.Gym, uint64(req.Id), confirm, actorID(ctx), s.now())
		return err
	})
	if err != nil {
		return nil, err
	}
	return DeleteActivity204Response{}, nil
}
