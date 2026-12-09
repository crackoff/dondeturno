package testdb

import (
	"context"
	"database/sql"
	"testing"
	"time"

	"dondeturno/internal/store"
)

// Gym inserts a gym (country UY, America/Montevideo) and returns it.
func Gym(t testing.TB, db *sql.DB, slug, name string) store.Gym {
	t.Helper()
	ctx := context.Background()
	q := store.New(db)
	id, err := q.CreateGym(ctx, store.CreateGymParams{Slug: slug, Name: name, Country: store.GymsCountryUY, Timezone: "America/Montevideo", Color: "#0A6E69"})
	if err != nil {
		t.Fatal(err)
	}
	g, err := q.GetGymByID(ctx, uint64(id))
	if err != nil {
		t.Fatal(err)
	}
	return g
}

// User inserts (or finds) a user by E.164 phone.
func User(t testing.TB, db *sql.DB, e164 string) store.User {
	t.Helper()
	ctx := context.Background()
	q := store.New(db)
	id, err := q.UpsertUserByPhone(ctx, e164)
	if err != nil {
		t.Fatal(err)
	}
	u, err := q.GetUserByID(ctx, uint64(id))
	if err != nil {
		t.Fatal(err)
	}
	return u
}

// Member adds a membership.
func Member(t testing.TB, db *sql.DB, gymID, userID uint64, role store.MembershipsRole, name string) store.Membership {
	t.Helper()
	ctx := context.Background()
	q := store.New(db)
	id, err := q.CreateMembership(ctx, store.CreateMembershipParams{
		GymID: gymID, UserID: userID, Role: role, FullName: name,
		InvitedAt: sql.NullTime{Time: time.Now().UTC().Truncate(time.Millisecond), Valid: true},
	})
	if err != nil {
		t.Fatal(err)
	}
	m, err := q.GetMembership(ctx, store.GetMembershipParams{GymID: gymID, ID: uint64(id)})
	if err != nil {
		t.Fatal(err)
	}
	return m
}
