// Package platform holds the platform owner's rules: gyms, their first admin, suspend and resume.
package platform

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"
	_ "time/tzdata" // gym timezones must resolve on hosts without zoneinfo

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/store"
)

// Errors (codes listed in api/openapi.yaml).
var (
	ErrSlugTaken       = apperr.Conflict("slug_taken", "slug already used by another gym")
	ErrSlugInvalid     = apperr.BadRequest("slug_invalid", "slug not allowed")
	ErrTimezoneInvalid = apperr.BadRequest("timezone_invalid", "unknown IANA timezone")
	ErrGymNotFound     = apperr.ErrGymNotFound
)

// DefaultColor is the gym color when none is given.
const DefaultColor = "#0A6E69"

// reserved slugs: words used by app routes (today's or likely ones), legal pages, or likely to confuse.
var reserved = map[string]bool{
	"admin": true, "api": true, "app": true, "assets": true, "auth": true, "g": true, "gyms": true, "i": true,
	"l": true, "login": true, "logout": true, "media": true, "platform": true, "static": true, "www": true,
	"dondeturno": true, "help": true, "support": true,
	"en": true, "es": true, "escuela": true, "escuelas": true, "registro": true, "entrar": true, "salir": true,
	"terminos": true, "terms": true, "privacidad": true, "privacy": true, "reembolsos": true, "refunds": true,
	"precios": true, "pricing": true, "pago": true, "pagos": true, "checkout": true, "billing": true,
	"ayuda": true, "soporte": true, "contacto": true, "legal": true, "blog": true, "mail": true, "email": true,
	"oauth": true, "signup": true, "root": true, "sistema": true, "system": true, "test": true,
}

// IsReservedSlug reports whether a slug is one of the reserved words.
func IsReservedSlug(slug string) bool { return reserved[slug] }

// ValidSlug checks a slug that already matches the API pattern against the reserved words.
func ValidSlug(slug string) error {
	if reserved[slug] {
		return ErrSlugInvalid
	}
	return nil
}

// ValidTimezone checks an IANA zone name ("America/Montevideo"; "UTC" allowed).
func ValidTimezone(tz string) error {
	if tz == "" || tz == "Local" || strings.TrimSpace(tz) != tz {
		return ErrTimezoneInvalid
	}
	if _, err := time.LoadLocation(tz); err != nil {
		return ErrTimezoneInvalid
	}
	return nil
}

// Service runs the platform rules.
type Service struct {
	DB   *sql.DB
	Auth *auth.Service
	Now  func() time.Time // nil → database.Now
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC().Truncate(time.Millisecond)
	}
	return database.Now()
}

// Gym is a gym with what the platform table shows.
type Gym struct {
	Gym           store.Gym
	Admins        []Admin
	StudentCount  int
	ScheduleCount int
}

// Admin of a gym.
type Admin struct {
	MembershipID uint64
	FullName     string
	Phone        string // E.164; "" for an admin who signed up by email
	Email        string // admins who signed up with Google or an email link; "" otherwise
	FirstLoginAt sql.NullTime
}

// List returns all gyms by name.
func (s *Service) List(ctx context.Context) ([]Gym, error) {
	q := store.New(s.DB)
	rows, err := q.PlatformListGyms(ctx)
	if err != nil {
		return nil, err
	}
	admins, err := q.PlatformListAdmins(ctx)
	if err != nil {
		return nil, err
	}
	byGym := map[uint64][]Admin{}
	for _, a := range admins {
		byGym[a.GymID] = append(byGym[a.GymID], Admin{MembershipID: a.ID, FullName: a.FullName, Phone: a.PhoneE164.String, Email: a.Email.String, FirstLoginAt: a.FirstLoginAt})
	}
	out := make([]Gym, 0, len(rows))
	for _, r := range rows {
		ad := byGym[r.Gym.ID]
		if ad == nil {
			ad = []Admin{}
		}
		out = append(out, Gym{Gym: r.Gym, Admins: ad, StudentCount: int(r.StudentCount), ScheduleCount: int(r.ScheduleCount)})
	}
	return out, nil
}

// Get loads one gym.
func (s *Service) Get(ctx context.Context, id uint64) (Gym, error) {
	q := store.New(s.DB)
	r, err := q.PlatformGetGym(ctx, id)
	if errors.Is(err, sql.ErrNoRows) {
		return Gym{}, ErrGymNotFound
	}
	if err != nil {
		return Gym{}, err
	}
	admins, err := q.PlatformListGymAdmins(ctx, id)
	if err != nil {
		return Gym{}, err
	}
	g := Gym{Gym: r.Gym, Admins: []Admin{}, StudentCount: int(r.StudentCount), ScheduleCount: int(r.ScheduleCount)}
	for _, a := range admins {
		g.Admins = append(g.Admins, Admin{MembershipID: a.ID, FullName: a.FullName, Phone: a.PhoneE164.String, Email: a.Email.String, FirstLoginAt: a.FirstLoginAt})
	}
	return g, nil
}

// NewGym is the "New gym" form.
type NewGym struct {
	Slug, Name, Country, Timezone, Color string
	AdminName                            string
	AdminPhone                           string // E.164
}

// Create makes the gym and its first admin and queues the admin's invite SMS, in one transaction.
func (s *Service) Create(ctx context.Context, ownerID uint64, in NewGym) (Gym, error) {
	if err := ValidSlug(in.Slug); err != nil {
		return Gym{}, err
	}
	if err := ValidTimezone(in.Timezone); err != nil {
		return Gym{}, err
	}
	if in.Color == "" {
		in.Color = DefaultColor
	}
	var gymID uint64
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		id, err := q.CreateGym(ctx, store.CreateGymParams{
			Slug: in.Slug, Name: in.Name, Country: store.GymsCountry(in.Country), Timezone: in.Timezone, Color: strings.ToUpper(in.Color),
		})
		if database.IsDuplicate(err) {
			return ErrSlugTaken
		}
		if err != nil {
			return err
		}
		gymID = uint64(id)
		uid, err := q.UpsertUserByPhone(ctx, in.AdminPhone)
		if err != nil {
			return err
		}
		mid, err := q.CreateMembership(ctx, store.CreateMembershipParams{
			GymID: gymID, UserID: uint64(uid), Role: store.MembershipsRoleAdmin, FullName: in.AdminName,
			InvitedAt: sql.NullTime{Time: s.now(), Valid: true},
		})
		if err != nil {
			return err
		}
		if _, err := s.Auth.IssueInvite(ctx, q, auth.Invite{
			UserID: uint64(uid), Phone: in.AdminPhone, GymID: gymID, GymName: in.Name, Role: string(store.MembershipsRoleAdmin),
		}); err != nil {
			return err
		}
		return audit(ctx, q, gymID, ownerID, "gym.create", map[string]any{"slug": in.Slug, "name": in.Name, "admin_membership_id": mid})
	})
	if err != nil {
		return Gym{}, err
	}
	return s.Get(ctx, gymID)
}

// GymChange is a PATCH of a gym (nil = unchanged).
type GymChange struct {
	Slug, Name, Country, Timezone, Color *string
}

// Update edits a gym.
func (s *Service) Update(ctx context.Context, ownerID, id uint64, ch GymChange) (Gym, error) {
	if ch.Slug != nil {
		if err := ValidSlug(*ch.Slug); err != nil {
			return Gym{}, err
		}
	}
	if ch.Timezone != nil {
		if err := ValidTimezone(*ch.Timezone); err != nil {
			return Gym{}, err
		}
	}
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		g, err := q.GetGymByID(ctx, id)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrGymNotFound
		}
		if err != nil {
			return err
		}
		p := store.PlatformUpdateGymParams{Slug: g.Slug, Name: g.Name, Country: g.Country, Timezone: g.Timezone, Color: g.Color, ID: g.ID}
		data := map[string]any{}
		set := func(field string, dst *string, v *string) {
			if v != nil && *v != *dst {
				data[field] = map[string]string{"from": *dst, "to": *v}
				*dst = *v
			}
		}
		set("slug", &p.Slug, ch.Slug)
		set("name", &p.Name, ch.Name)
		set("timezone", &p.Timezone, ch.Timezone)
		if ch.Color != nil {
			c := strings.ToUpper(*ch.Color)
			set("color", &p.Color, &c)
		}
		if ch.Country != nil && *ch.Country != string(p.Country) {
			data["country"] = map[string]string{"from": string(p.Country), "to": *ch.Country}
			p.Country = store.GymsCountry(*ch.Country)
		}
		if len(data) == 0 {
			return nil
		}
		err = q.PlatformUpdateGym(ctx, p)
		if database.IsDuplicate(err) {
			return ErrSlugTaken
		}
		if err != nil {
			return err
		}
		return audit(ctx, q, g.ID, ownerID, "gym.update", data)
	})
	if err != nil {
		return Gym{}, err
	}
	return s.Get(ctx, id)
}

// SetStatus suspends or resumes a gym (idempotent; data is kept). A suspended gym answers 403 gym_suspended
// to its admins, teachers and students (auth.AuthorizeMiddleware).
func (s *Service) SetStatus(ctx context.Context, ownerID, id uint64, status store.GymsStatus) (Gym, error) {
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		g, err := q.GetGymByID(ctx, id)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrGymNotFound
		}
		if err != nil {
			return err
		}
		if g.Status == status {
			return nil
		}
		if err := q.SetGymStatus(ctx, store.SetGymStatusParams{Status: status, ID: g.ID}); err != nil {
			return err
		}
		action := "gym.resume"
		if status == store.GymsStatusSuspended {
			action = "gym.suspend"
		}
		return audit(ctx, q, g.ID, ownerID, action, nil)
	})
	if err != nil {
		return Gym{}, err
	}
	return s.Get(ctx, id)
}

func audit(ctx context.Context, q *store.Queries, gymID, actorID uint64, action string, data map[string]any) error {
	var raw json.RawMessage
	if len(data) > 0 {
		b, err := json.Marshal(data)
		if err != nil {
			return err
		}
		raw = b
	}
	id := sql.NullInt64{Int64: int64(gymID), Valid: true}
	return q.InsertAudit(ctx, store.InsertAuditParams{
		GymID: id, ActorUserID: sql.NullInt64{Int64: int64(actorID), Valid: actorID != 0},
		Action: action, Entity: "gym", EntityID: id, Data: raw,
	})
}
