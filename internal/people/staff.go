package people

import (
	"context"
	"database/sql"

	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/sms"
	"dondeturno/internal/store"
)

func isStaff(r store.MembershipsRole) bool {
	return r == store.MembershipsRoleAdmin || r == store.MembershipsRoleTeacher
}

// ListStaff returns admins then teachers, by name.
func (s *Service) ListStaff(ctx context.Context, gymID uint64) ([]Person, error) {
	rows, err := store.New(s.DB).StaffList(ctx, gymID)
	if err != nil {
		return nil, err
	}
	list := make([]Person, 0, len(rows))
	for _, r := range rows {
		list = append(list, Person{Membership: r.Membership, Phone: r.PhoneE164.String, Email: r.Email.String, PhotoKey: r.PhotoKey, LastLoginAt: r.LastLoginAt})
	}
	return list, nil
}

// GetStaff loads one admin or teacher of the gym.
func (s *Service) GetStaff(ctx context.Context, gymID, id uint64) (Person, error) {
	r, err := store.New(s.DB).StaffGet(ctx, store.StaffGetParams{GymID: gymID, ID: id})
	if err != nil {
		return Person{}, notFound(err, ErrStaffNotFound)
	}
	return Person{Membership: r.Membership, Phone: r.PhoneE164.String, Email: r.Email.String, PhotoKey: r.PhotoKey, LastLoginAt: r.LastLoginAt}, nil
}

// NewStaff is the "add admin or teacher" form.
type NewStaff struct {
	FullName string
	Phone    string // E.164
	Role     store.MembershipsRole
}

// CreateStaff adds an admin or teacher and sends the invite SMS. A person is staff once per gym
// (change the role with UpdateStaff); being a student of the same gym too is fine.
func (s *Service) CreateStaff(ctx context.Context, a Actor, in NewStaff) (Person, error) {
	var id uint64
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		// Before the membership row (it references the gym): see sms.LockGymInvites.
		if err := sms.LockGymInvites(ctx, q, a.Gym.ID); err != nil {
			return err
		}
		uid64, err := q.UpsertUserByPhone(ctx, in.Phone)
		if err != nil {
			return err
		}
		uid := uint64(uid64)
		ms, err := q.ListUserGymMemberships(ctx, store.ListUserGymMembershipsParams{GymID: a.Gym.ID, UserID: uid})
		if err != nil {
			return err
		}
		for _, m := range ms {
			if isStaff(m.Role) {
				return ErrStaffExists
			}
		}
		mid, err := q.CreateMembership(ctx, store.CreateMembershipParams{
			GymID: a.Gym.ID, UserID: uid, Role: in.Role, FullName: in.FullName, InvitedAt: nullTime(s.now()),
		})
		if database.IsDuplicate(err) {
			return ErrStaffExists
		}
		if err != nil {
			return err
		}
		id = uint64(mid)
		if _, err := s.Auth.IssueInvite(ctx, q, auth.Invite{UserID: uid, Phone: in.Phone, GymID: a.Gym.ID, GymName: a.Gym.Name, Role: string(in.Role)}); err != nil {
			return err
		}
		return audit(ctx, q, a, "staff.create", "membership", id, map[string]any{"full_name": in.FullName, "role": in.Role})
	})
	if err != nil {
		return Person{}, err
	}
	return s.GetStaff(ctx, a.Gym.ID, id)
}

// StaffChange is a PATCH of a staff member (nil = unchanged).
type StaffChange struct {
	FullName *string
	Role     *store.MembershipsRole
}

// lockStaff locks the gym's admin rows, then the member's row, and returns both. Every change that could
// leave the gym without an admin takes the admin locks first, so two concurrent demotions cannot both pass.
func lockStaff(ctx context.Context, q *store.Queries, gymID, id uint64) (store.Membership, int, error) {
	admins, err := q.StaffLockAdmins(ctx, gymID)
	if err != nil {
		return store.Membership{}, 0, err
	}
	m, err := q.StaffGetForUpdate(ctx, store.StaffGetForUpdateParams{GymID: gymID, ID: id})
	if err != nil {
		return store.Membership{}, 0, notFound(err, ErrStaffNotFound)
	}
	return m, len(admins), nil
}

// UpdateStaff changes the name or role. Demoting the last admin answers ErrLastAdmin.
func (s *Service) UpdateStaff(ctx context.Context, a Actor, id uint64, ch StaffChange) (Person, error) {
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		m, admins, err := lockStaff(ctx, q, a.Gym.ID, id)
		if err != nil {
			return err
		}
		data := map[string]any{}
		if ch.Role != nil && *ch.Role != m.Role {
			if m.Role == store.MembershipsRoleAdmin && admins <= 1 {
				return ErrLastAdmin
			}
			if err := q.StaffSetRole(ctx, store.StaffSetRoleParams{Role: *ch.Role, GymID: a.Gym.ID, ID: m.ID}); err != nil {
				return err
			}
			data["role"] = map[string]any{"from": m.Role, "to": *ch.Role}
		}
		if ch.FullName != nil && *ch.FullName != m.FullName {
			if err := q.SetMembershipFullName(ctx, store.SetMembershipFullNameParams{FullName: *ch.FullName, GymID: a.Gym.ID, ID: m.ID}); err != nil {
				return err
			}
			data["full_name"] = map[string]string{"from": m.FullName, "to": *ch.FullName}
		}
		if len(data) == 0 {
			return nil
		}
		return audit(ctx, q, a, "staff.update", "membership", m.ID, data)
	})
	if err != nil {
		return Person{}, err
	}
	return s.GetStaff(ctx, a.Gym.ID, id)
}

// DeleteStaff removes an admin or teacher. Removing the last admin answers ErrLastAdmin.
func (s *Service) DeleteStaff(ctx context.Context, a Actor, id uint64) error {
	return database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		m, admins, err := lockStaff(ctx, q, a.Gym.ID, id)
		if err != nil {
			return err
		}
		if m.Role == store.MembershipsRoleAdmin && admins <= 1 {
			return ErrLastAdmin
		}
		if err := q.PeopleDeleteMembership(ctx, store.PeopleDeleteMembershipParams{GymID: a.Gym.ID, ID: m.ID}); err != nil {
			return err
		}
		return audit(ctx, q, a, "staff.delete", "membership", m.ID, map[string]any{"full_name": m.FullName, "role": m.Role, "user_id": m.UserID})
	})
}
