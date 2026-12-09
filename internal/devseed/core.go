package devseed

import (
	"context"
	"database/sql"
	"errors"

	"dondeturno/internal/phone"
	"dondeturno/internal/store"
)

// Demo gym and people (names and phones from design/).
const (
	GymSlug      = "nautico-ribera"
	GymName      = "Náutico Ribera"
	OwnerPhone   = "+59899000001"
	AdminPhone   = "+59899500100"
	TeacherPhone = "+59899500120"
	StudentPhone = "+59899123456" // Laura Martín, the student of the student-app screens
)

type person struct {
	name, country, phone string
	hold                 bool // "En pausa"
	neverLoggedIn        bool // "SMS enviado · todavía no entró"
}

var students = []person{
	{name: "Laura Martín", country: "UY", phone: "099 123 456"},
	{name: "Ana Torres", country: "UY", phone: "099 123 401"},
	{name: "Bruno Díaz", country: "UY", phone: "098 245 102"},
	{name: "Carla Ruiz", country: "UY", phone: "094 310 553", hold: true},
	{name: "Diego Pérez", country: "UY", phone: "099 802 114"},
	{name: "Elena Gómez", country: "UY", phone: "091 567 205"},
	{name: "Facundo Silva", country: "AR", phone: "+54 9 11 5555-0106", hold: true},
	{name: "Gabriela Romero", country: "BR", phone: "+55 11 91234-0107"},
	{name: "Hernán López", country: "UY", phone: "095 430 718"},
	{name: "Martina Sosa", country: "UY", phone: "097 118 940", neverLoggedIn: true},
}

func init() {
	Register(Step{Name: "core: gym, owner, staff, students", Order: 10, Run: seedCore})
}

func seedCore(ctx context.Context, e *Env) error {
	q := e.Q
	// Platform owner (design: "+598 99 000 001").
	ownerID, err := q.UpsertUserByPhone(ctx, OwnerPhone)
	if err != nil {
		return err
	}
	if err := q.SetUserPlatformOwner(ctx, store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: uint64(ownerID)}); err != nil {
		return err
	}

	g, err := q.GetGymBySlug(ctx, GymSlug)
	if errors.Is(err, sql.ErrNoRows) {
		id, err := q.CreateGym(ctx, store.CreateGymParams{
			Slug: GymSlug, Name: GymName, Country: store.GymsCountryUY, Timezone: "America/Montevideo", Color: "#0A6E69",
		})
		if err != nil {
			return err
		}
		g, err = q.GetGymByID(ctx, uint64(id))
		if err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	e.Gym = g

	if e.Admin, err = member(ctx, e, AdminPhone, store.MembershipsRoleAdmin, "Lucía Méndez", true); err != nil {
		return err
	}
	if e.Teacher, err = member(ctx, e, TeacherPhone, store.MembershipsRoleTeacher, "Martín Acosta", true); err != nil {
		return err
	}
	for _, p := range students {
		m, err := member(ctx, e, phone.MustParse(p.country, p.phone), store.MembershipsRoleStudent, p.name, !p.neverLoggedIn)
		if err != nil {
			return err
		}
		if p.hold && m.Status != store.MembershipsStatusHold {
			since := sql.NullTime{Time: e.Now, Valid: true}
			if err := q.SetMembershipStatus(ctx, store.SetMembershipStatusParams{
				Status: store.MembershipsStatusHold, HoldSince: since, GymID: g.ID, ID: m.ID,
			}); err != nil {
				return err
			}
			m.Status, m.HoldSince = store.MembershipsStatusHold, since
		}
		e.Students[p.name] = m
		e.StudentList = append(e.StudentList, m)
	}
	return nil
}

// member upserts the user and the membership; loggedIn marks first and last login so the admin
// table shows "Último ingreso".
func member(ctx context.Context, e *Env, e164 string, role store.MembershipsRole, name string, loggedIn bool) (store.Membership, error) {
	q := e.Q
	uid, err := q.UpsertUserByPhone(ctx, e164)
	if err != nil {
		return store.Membership{}, err
	}
	m, err := q.GetMembershipByGymUserRole(ctx, store.GetMembershipByGymUserRoleParams{GymID: e.Gym.ID, UserID: uint64(uid), Role: role})
	if errors.Is(err, sql.ErrNoRows) {
		now := sql.NullTime{Time: e.Now, Valid: true}
		id, err := q.CreateMembership(ctx, store.CreateMembershipParams{
			GymID: e.Gym.ID, UserID: uint64(uid), Role: role, FullName: name, InvitedAt: now,
		})
		if err != nil {
			return store.Membership{}, err
		}
		if loggedIn {
			if err := q.MarkMembershipFirstLogin(ctx, store.MarkMembershipFirstLoginParams{FirstLoginAt: now, ID: uint64(id)}); err != nil {
				return store.Membership{}, err
			}
			if err := q.SetUserLastLogin(ctx, store.SetUserLastLoginParams{LastLoginAt: now, ID: uint64(uid)}); err != nil {
				return store.Membership{}, err
			}
		}
		return q.GetMembership(ctx, store.GetMembershipParams{GymID: e.Gym.ID, ID: uint64(id)})
	}
	return m, err
}
