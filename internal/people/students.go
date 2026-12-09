package people

import (
	"context"
	"database/sql"
	"slices"
	"strconv"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// StudentFilter is the students list query.
type StudentFilter struct {
	Q          string
	Status     string // "" = all, "active", "hold"
	ScheduleID uint64 // 0 = all
	Limit      int
	Offset     int
}

// Counts are the filter chips (they ignore Status).
type Counts struct{ All, Active, Hold int }

// ListStudents returns one page of students sorted by name, the total for the filters and the chip counts.
func (s *Service) ListStudents(ctx context.Context, gymID uint64, f StudentFilter) ([]Person, int, Counts, error) {
	q := store.New(s.DB)
	name, p1, p2 := SearchPatterns(f.Q)
	sched := sql.NullInt64{Int64: int64(f.ScheduleID), Valid: f.ScheduleID != 0}
	status := store.NullMembershipsStatus{MembershipsStatus: store.MembershipsStatus(f.Status), Valid: f.Status != ""}
	if f.Limit <= 0 {
		f.Limit = 50
	}
	rows, err := q.PeopleListStudents(ctx, store.PeopleListStudentsParams{
		GymID: gymID, Status: status, NameLike: name, PhoneLike: p1, PhoneLike2: p2, ScheduleID: sched,
		Limit: int32(f.Limit), Offset: int32(f.Offset),
	})
	if err != nil {
		return nil, 0, Counts{}, err
	}
	c, err := q.PeopleCountStudents(ctx, store.PeopleCountStudentsParams{
		GymID: gymID, NameLike: name, PhoneLike: p1, PhoneLike2: p2, ScheduleID: sched,
	})
	if err != nil {
		return nil, 0, Counts{}, err
	}
	counts := Counts{All: int(c.AllCount), Active: int(c.ActiveCount), Hold: int(c.HoldCount)}
	total := counts.All
	switch f.Status {
	case "active":
		total = counts.Active
	case "hold":
		total = counts.Hold
	}
	list := make([]Person, 0, len(rows))
	for _, r := range rows {
		list = append(list, Person{Membership: r.Membership, Phone: r.PhoneE164, PhotoKey: r.PhotoKey, LastLoginAt: r.LastLoginAt})
	}
	if err := s.fillStudents(ctx, q, gymID, list); err != nil {
		return nil, 0, Counts{}, err
	}
	return list, total, counts, nil
}

// GetStudent loads one student of the gym.
func (s *Service) GetStudent(ctx context.Context, gymID, id uint64) (Person, error) {
	return s.getStudent(ctx, store.New(s.DB), gymID, id)
}

func (s *Service) getStudent(ctx context.Context, q *store.Queries, gymID, id uint64) (Person, error) {
	r, err := q.PeopleGetStudent(ctx, store.PeopleGetStudentParams{GymID: gymID, ID: id})
	if err != nil {
		return Person{}, notFound(err, ErrStudentNotFound)
	}
	list := []Person{{Membership: r.Membership, Phone: r.PhoneE164, PhotoKey: r.PhotoKey, LastLoginAt: r.LastLoginAt}}
	if err := s.fillStudents(ctx, q, gymID, list); err != nil {
		return Person{}, err
	}
	return list[0], nil
}

// fillStudents adds schedules and upcoming bookings (two queries for the whole page).
func (s *Service) fillStudents(ctx context.Context, q *store.Queries, gymID uint64, list []Person) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]uint64, len(list))
	idx := make(map[uint64]int, len(list))
	for i, p := range list {
		ids[i] = p.Membership.ID
		idx[p.Membership.ID] = i
		list[i].Schedules = []Schedule{}
	}
	scheds, err := q.PeopleListStudentSchedules(ctx, store.PeopleListStudentSchedulesParams{GymID: gymID, MembershipIds: ids})
	if err != nil {
		return err
	}
	for _, r := range scheds {
		i := idx[r.MembershipID]
		list[i].Schedules = append(list[i].Schedules, Schedule{ID: r.ID, Name: r.Name})
	}
	counts, err := q.PeopleCountUpcomingBookings(ctx, store.PeopleCountUpcomingBookingsParams{GymID: gymID, MembershipIds: ids, Now: s.now()})
	if err != nil {
		return err
	}
	for _, r := range counts {
		list[idx[r.MembershipID]].UpcomingBookings = int(r.N)
	}
	return nil
}

// checkSchedules dedupes ids and checks they all belong to the gym.
func checkSchedules(ctx context.Context, q *store.Queries, gymID uint64, ids []int64) ([]uint64, error) {
	want := make([]uint64, 0, len(ids))
	for _, id := range ids {
		if id <= 0 {
			return nil, ErrScheduleNotFound
		}
		if !slices.Contains(want, uint64(id)) {
			want = append(want, uint64(id))
		}
	}
	if len(want) == 0 {
		return want, nil
	}
	found, err := q.PeopleScheduleIDsInGym(ctx, store.PeopleScheduleIDsInGymParams{GymID: gymID, Ids: want})
	if err != nil {
		return nil, err
	}
	if len(found) != len(want) {
		return nil, ErrScheduleNotFound
	}
	return want, nil
}

// NewStudent is the "Nuevo estudiante" form.
type NewStudent struct {
	FullName    string
	Phone       string // E.164
	ScheduleIDs []int64
}

// CreateStudent upserts the user, creates the student membership and schedule access, and sends the invite
// SMS, all in one transaction.
func (s *Service) CreateStudent(ctx context.Context, a Actor, in NewStudent) (Person, error) {
	var id uint64
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		scheds, err := checkSchedules(ctx, q, a.Gym.ID, in.ScheduleIDs)
		if err != nil {
			return err
		}
		uid, err := q.UpsertUserByPhone(ctx, in.Phone)
		if err != nil {
			return err
		}
		now := s.now()
		mid, err := q.CreateMembership(ctx, store.CreateMembershipParams{
			GymID: a.Gym.ID, UserID: uint64(uid), Role: store.MembershipsRoleStudent, FullName: in.FullName, InvitedAt: nullTime(now),
		})
		if database.IsDuplicate(err) {
			return ErrStudentExists
		}
		if err != nil {
			return err
		}
		id = uint64(mid)
		for _, sid := range scheds {
			if err := q.AddScheduleAccess(ctx, store.AddScheduleAccessParams{GymID: a.Gym.ID, ScheduleID: sid, MembershipID: id}); err != nil {
				return err
			}
		}
		if _, err := s.Auth.IssueInvite(ctx, q, auth.Invite{
			UserID: uint64(uid), Phone: in.Phone, GymID: a.Gym.ID, GymName: a.Gym.Name, Role: string(store.MembershipsRoleStudent),
		}); err != nil {
			return err
		}
		return audit(ctx, q, a, "student.create", "membership", id, map[string]any{"full_name": in.FullName, "schedule_ids": scheds})
	})
	if err != nil {
		return Person{}, err
	}
	return s.GetStudent(ctx, a.Gym.ID, id)
}

// StudentChange is a PATCH of a student (nil = unchanged).
type StudentChange struct {
	FullName *string
	Phone    *string // E.164
}

// UpdateStudent changes the name and/or phone. A new phone moves the membership to the user with that phone
// (created if needed) and sends a new invite. When the membership has booking rows (which reference
// (membership, user)), a new membership is created for the new user, schedules and bookings move to it and
// the old one is deleted, so the returned Person may have a new id.
func (s *Service) UpdateStudent(ctx context.Context, a Actor, id uint64, ch StudentChange) (Person, error) {
	out := id // the closure may run again: never overwrite id itself
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		out = id
		m, err := q.PeopleGetStudentForUpdate(ctx, store.PeopleGetStudentForUpdateParams{GymID: a.Gym.ID, ID: id})
		if err != nil {
			return notFound(err, ErrStudentNotFound)
		}
		data := map[string]any{}
		if ch.FullName != nil && *ch.FullName != m.FullName {
			if err := q.SetMembershipFullName(ctx, store.SetMembershipFullNameParams{FullName: *ch.FullName, GymID: a.Gym.ID, ID: m.ID}); err != nil {
				return err
			}
			data["full_name"] = map[string]string{"from": m.FullName, "to": *ch.FullName}
			m.FullName = *ch.FullName
		}
		if ch.Phone != nil {
			cur, err := q.GetUserByID(ctx, m.UserID)
			if err != nil {
				return err
			}
			if cur.PhoneE164 != *ch.Phone {
				newID, err := s.movePhone(ctx, q, a, m, *ch.Phone)
				if err != nil {
					return err
				}
				data["phone_changed"] = true
				if newID != m.ID {
					data["new_membership_id"] = newID
				}
				out = newID
			}
		}
		if len(data) == 0 {
			return nil
		}
		return audit(ctx, q, a, "student.update", "membership", m.ID, data)
	})
	if err != nil {
		return Person{}, err
	}
	return s.GetStudent(ctx, a.Gym.ID, out)
}

func (s *Service) movePhone(ctx context.Context, q *store.Queries, a Actor, m store.Membership, phone string) (uint64, error) {
	uid64, err := q.UpsertUserByPhone(ctx, phone)
	if err != nil {
		return 0, err
	}
	uid := uint64(uid64)
	_, err = q.GetMembershipByGymUserRole(ctx, store.GetMembershipByGymUserRoleParams{GymID: a.Gym.ID, UserID: uid, Role: store.MembershipsRoleStudent})
	if err == nil {
		return 0, ErrStudentExists
	}
	if err != sql.ErrNoRows {
		return 0, err
	}
	now := s.now()
	n, err := q.PeopleCountBookingRows(ctx, store.PeopleCountBookingRowsParams{GymID: a.Gym.ID, MembershipID: m.ID})
	if err != nil {
		return 0, err
	}
	newID := m.ID
	if n == 0 {
		if err := q.PeopleSetMembershipUser(ctx, store.PeopleSetMembershipUserParams{UserID: uid, GymID: a.Gym.ID, ID: m.ID}); err != nil {
			return 0, err
		}
	} else {
		mid, err := q.PeopleCreateMembershipCopy(ctx, store.PeopleCreateMembershipCopyParams{
			GymID: a.Gym.ID, UserID: uid, Role: store.MembershipsRoleStudent, FullName: m.FullName,
			Status: m.Status, HoldSince: m.HoldSince, InvitedAt: nullTime(now),
		})
		if err != nil {
			return 0, err
		}
		newID = uint64(mid)
		if err := q.PeopleCopyScheduleAccess(ctx, store.PeopleCopyScheduleAccessParams{ToMembershipID: newID, GymID: a.Gym.ID, FromMembershipID: m.ID}); err != nil {
			return 0, err
		}
		if err := q.PeopleMoveBookings(ctx, store.PeopleMoveBookingsParams{ToMembershipID: newID, ToUserID: uid, GymID: a.Gym.ID, FromMembershipID: m.ID}); err != nil {
			return 0, err
		}
		if err := q.PeopleDeleteMembership(ctx, store.PeopleDeleteMembershipParams{GymID: a.Gym.ID, ID: m.ID}); err != nil {
			return 0, err
		}
	}
	if _, err := s.Auth.IssueInvite(ctx, q, auth.Invite{UserID: uid, Phone: phone, GymID: a.Gym.ID, GymName: a.Gym.Name, Role: string(store.MembershipsRoleStudent)}); err != nil {
		return 0, err
	}
	if err := q.SetMembershipInvited(ctx, store.SetMembershipInvitedParams{InvitedAt: nullTime(now), GymID: a.Gym.ID, ID: newID}); err != nil {
		return 0, err
	}
	return newID, nil
}

// lockStudent locks the student's user row first (same order as booking, §7), then the membership row.
func lockStudent(ctx context.Context, q *store.Queries, gymID, id uint64) (store.Membership, error) {
	m, err := q.GetMembership(ctx, store.GetMembershipParams{GymID: gymID, ID: id})
	if err != nil || m.Role != store.MembershipsRoleStudent {
		return store.Membership{}, notFound(orNoRows(err), ErrStudentNotFound)
	}
	if _, err := q.LockUser(ctx, m.UserID); err != nil {
		return store.Membership{}, err
	}
	m, err = q.PeopleGetStudentForUpdate(ctx, store.PeopleGetStudentForUpdateParams{GymID: gymID, ID: id})
	return m, notFound(err, ErrStudentNotFound)
}

func orNoRows(err error) error {
	if err == nil {
		return sql.ErrNoRows
	}
	return err
}

// Hold puts a student on hold ("En pausa"): they still see classes but cannot book. Future bookings are kept
// unless cancelFuture. Idempotent. Returns the student and how many bookings were cancelled.
func (s *Service) Hold(ctx context.Context, a Actor, id uint64, cancelFuture bool) (Person, int, error) {
	var cancelled int64
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		m, err := lockStudent(ctx, q, a.Gym.ID, id)
		if err != nil {
			return err
		}
		now := s.now()
		changed := m.Status != store.MembershipsStatusHold
		if changed {
			if err := q.SetMembershipStatus(ctx, store.SetMembershipStatusParams{
				Status: store.MembershipsStatusHold, HoldSince: nullTime(now), GymID: a.Gym.ID, ID: m.ID,
			}); err != nil {
				return err
			}
		}
		if cancelFuture {
			cancelled, err = q.PeopleCancelFutureBookings(ctx, store.PeopleCancelFutureBookingsParams{
				CancelledAt: nullTime(now), ActorUserID: nullID(a.UserID), GymID: a.Gym.ID, MembershipID: m.ID, Now: now,
			})
			if err != nil {
				return err
			}
		}
		if !changed && cancelled == 0 {
			return nil
		}
		return audit(ctx, q, a, "student.hold", "membership", m.ID, map[string]any{"cancelled_bookings": cancelled})
	})
	if err != nil {
		return Person{}, 0, err
	}
	p, err := s.GetStudent(ctx, a.Gym.ID, id)
	return p, int(cancelled), err
}

// Unhold reactivates a student. Idempotent.
func (s *Service) Unhold(ctx context.Context, a Actor, id uint64) (Person, error) {
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		m, err := lockStudent(ctx, q, a.Gym.ID, id)
		if err != nil {
			return err
		}
		if m.Status == store.MembershipsStatusActive {
			return nil
		}
		if err := q.SetMembershipStatus(ctx, store.SetMembershipStatusParams{
			Status: store.MembershipsStatusActive, GymID: a.Gym.ID, ID: m.ID,
		}); err != nil {
			return err
		}
		return audit(ctx, q, a, "student.unhold", "membership", m.ID, map[string]any{"hold_since": m.HoldSince.Time})
	})
	if err != nil {
		return Person{}, err
	}
	return s.GetStudent(ctx, a.Gym.ID, id)
}

// ResendLink sends a new invite ("Reenviar link"); older unused invites of the user are revoked.
// Rate limited per membership (auth.LimitResendPerMember).
func (s *Service) ResendLink(ctx context.Context, a Actor, id uint64) error {
	m, err := store.New(s.DB).PeopleGetStudent(ctx, store.PeopleGetStudentParams{GymID: a.Gym.ID, ID: id})
	if err != nil {
		return notFound(err, ErrStudentNotFound)
	}
	l := auth.LimitResendPerMember
	if s.Auth.Limiter != nil && !s.Auth.Limiter.Allow("resend:member:"+strconv.FormatUint(id, 10), l.N, l.Window) {
		return apperr.ErrRateLimited
	}
	return database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		if _, err := s.Auth.IssueInvite(ctx, q, auth.Invite{
			UserID: m.Membership.UserID, Phone: m.PhoneE164, GymID: a.Gym.ID, GymName: a.Gym.Name, Role: string(store.MembershipsRoleStudent),
		}); err != nil {
			return err
		}
		return q.SetMembershipInvited(ctx, store.SetMembershipInvitedParams{InvitedAt: nullTime(s.now()), GymID: a.Gym.ID, ID: id})
	})
}

// SetSchedules replaces the schedules a student can see (existing bookings are kept).
func (s *Service) SetSchedules(ctx context.Context, a Actor, id uint64, scheduleIDs []int64) (Person, error) {
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		m, err := q.PeopleGetStudentForUpdate(ctx, store.PeopleGetStudentForUpdateParams{GymID: a.Gym.ID, ID: id})
		if err != nil {
			return notFound(err, ErrStudentNotFound)
		}
		scheds, err := checkSchedules(ctx, q, a.Gym.ID, scheduleIDs)
		if err != nil {
			return err
		}
		if err := q.PeopleClearScheduleAccess(ctx, store.PeopleClearScheduleAccessParams{GymID: a.Gym.ID, MembershipID: m.ID}); err != nil {
			return err
		}
		for _, sid := range scheds {
			if err := q.AddScheduleAccess(ctx, store.AddScheduleAccessParams{GymID: a.Gym.ID, ScheduleID: sid, MembershipID: m.ID}); err != nil {
				return err
			}
		}
		return audit(ctx, q, a, "student.schedules", "membership", m.ID, map[string]any{"schedule_ids": scheds})
	})
	if err != nil {
		return Person{}, err
	}
	return s.GetStudent(ctx, a.Gym.ID, id)
}
