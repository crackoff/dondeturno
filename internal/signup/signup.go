// Package signup holds the rules of public school self-registration (§5.3): the live slug check and
// POST /signup/schools, which creates a school with the caller as its admin.
package signup

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/database"
	"dondeturno/internal/platform"
	"dondeturno/internal/store"
)

// Versions of the legal documents a school accepts on registration (the "Última actualización" date of
// /terminos and /privacidad). Bump with the documents.
const (
	TermsVersion   = "2026-12-10"
	PrivacyVersion = "2026-12-10"
)

// MaxSchoolsPerUser caps self-registered schools per user.
const MaxSchoolsPerUser = 3

// Rate limits.
var (
	LimitCreatePerUser = auth.Limit{N: 5, Window: time.Hour}
	LimitCreatePerIP   = auth.Limit{N: 10, Window: time.Hour}
	LimitCheckPerUser  = auth.Limit{N: 120, Window: 10 * time.Minute}
)

// Errors (codes listed in api/openapi.yaml).
var (
	// ErrSignupUnavailable: registration is off (production without Turnstile: never taken without the check).
	ErrSignupUnavailable = apperr.New(http.StatusServiceUnavailable, "signup_unavailable", "school registration is not open yet")
	ErrEmailNotVerified  = apperr.Forbidden("email_not_verified", "sign in with Google or an email link first")
	ErrTermsRequired     = apperr.BadRequest("terms_required", "the Terms and Privacy Policy must be accepted")
	ErrSchoolLimit       = apperr.Conflict("school_limit", "too many schools for this account")
	ErrSlugInvalid       = platform.ErrSlugInvalid
	ErrSlugTaken         = platform.ErrSlugTaken
	ErrTimezoneInvalid   = platform.ErrTimezoneInvalid
)

// Timezones lists each country's zones, the default first (mirrored in the SPA).
var Timezones = map[string][]string{
	"UY": {"America/Montevideo"},
	"AR": {"America/Argentina/Buenos_Aires", "America/Argentina/Cordoba", "America/Argentina/Mendoza", "America/Argentina/Ushuaia"},
}

var slugRE = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$`)

const maxSlugLen = 50

// Status of a slug check.
type Status string

const (
	Available Status = "available"
	Invalid   Status = "invalid"
	Taken     Status = "taken"
)

// Check is the result of the live slug check.
type Check struct {
	Slug        string
	Status      Status
	Suggestions []string
}

// Service runs the registration rules.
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

// Slugify turns a name into a slug: lowercase ASCII letters and digits joined by single dashes
// ("Yoga Malvín" → "yoga-malvin").
func Slugify(v string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(v) {
		r = fold(r)
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			if dash && b.Len() > 0 {
				b.WriteByte('-')
			}
			dash = false
			b.WriteRune(r)
		default:
			dash = true
		}
	}
	out := b.String()
	if len(out) > maxSlugLen {
		out = strings.TrimRight(out[:maxSlugLen], "-")
	}
	return out
}

// fold maps the accented letters of Spanish and Portuguese to ASCII.
func fold(r rune) rune {
	if r < unicode.MaxASCII {
		return r
	}
	switch r {
	case 'á', 'à', 'â', 'ä', 'ã', 'å':
		return 'a'
	case 'é', 'è', 'ê', 'ë':
		return 'e'
	case 'í', 'ì', 'î', 'ï':
		return 'i'
	case 'ó', 'ò', 'ô', 'ö', 'õ':
		return 'o'
	case 'ú', 'ù', 'û', 'ü':
		return 'u'
	case 'ñ':
		return 'n'
	case 'ç':
		return 'c'
	}
	return r
}

// ValidSlug reports whether a slug matches the API pattern and is not a reserved word.
func ValidSlug(slug string) bool {
	return slugRE.MatchString(slug) && !platform.IsReservedSlug(slug)
}

// candidates are the alternatives the registration board offers for a slug, then numbered ones.
func candidates(slug, name, country string) []string {
	c := strings.ToLower(country)
	if c != "ar" {
		c = "uy"
	}
	city := "-mvd"
	if c == "ar" {
		city = "-ba"
	}
	base := Slugify(name)
	if slug == "" {
		slug = base
	}
	first := base
	if base == "" || base == slug {
		first = slug + "-" + c
	}
	list := []string{first, slug + city, "club-" + slug}
	for i := 2; i <= 9; i++ {
		list = append(list, slug+"-"+strconv.Itoa(i))
	}
	out := make([]string, 0, len(list))
	seen := map[string]bool{slug: true}
	for _, x := range list {
		if len(x) > maxSlugLen || seen[x] || !ValidSlug(x) {
			continue
		}
		seen[x] = true
		out = append(out, x)
	}
	return out
}

// suggest returns up to 3 free alternatives.
func suggest(ctx context.Context, q *store.Queries, slug, name, country string) ([]string, error) {
	slug = Slugify(slug)
	list := candidates(slug, name, country)
	if len(list) == 0 {
		return []string{}, nil
	}
	taken, err := q.GymSlugsTaken(ctx, list)
	if err != nil {
		return nil, err
	}
	used := map[string]bool{}
	for _, t := range taken {
		used[t] = true
	}
	out := []string{}
	for _, x := range list {
		if !used[x] {
			out = append(out, x)
			if len(out) == 3 {
				break
			}
		}
	}
	return out, nil
}

// CheckSlug is the live check of the registration form (GET /signup/slug).
func (s *Service) CheckSlug(ctx context.Context, userID uint64, slug, name, country string) (Check, error) {
	if !s.Auth.CaptchaReady() {
		return Check{}, ErrSignupUnavailable
	}
	if !s.Auth.Limiter.Allow("signup-slug:user:"+strconv.FormatUint(userID, 10), LimitCheckPerUser.N, LimitCheckPerUser.Window) {
		return Check{}, apperr.ErrRateLimited
	}
	q := store.New(s.DB)
	res := Check{Slug: slug, Status: Available, Suggestions: []string{}}
	switch {
	case !ValidSlug(slug):
		res.Status = Invalid
	default:
		taken, err := q.GymSlugExists(ctx, slug)
		if err != nil {
			return Check{}, err
		}
		if !taken {
			return res, nil
		}
		res.Status = Taken
	}
	sg, err := suggest(ctx, q, slug, name, country)
	if err != nil {
		return Check{}, err
	}
	res.Suggestions = sg
	return res, nil
}

// NewSchool is the registration form.
type NewSchool struct {
	Name, Slug, Country, Timezone string
	AcceptTerms                   bool
	TurnstileToken                string
}

// Create registers a school with the caller as its admin, records the legal acceptance and returns the gym id.
func (s *Service) Create(ctx context.Context, u store.User, in NewSchool, ip string) (uint64, error) {
	if !s.Auth.CaptchaReady() {
		return 0, ErrSignupUnavailable
	}
	uid := strconv.FormatUint(u.ID, 10)
	if !s.Auth.Limiter.Allow("signup:ip:"+ip, LimitCreatePerIP.N, LimitCreatePerIP.Window) ||
		!s.Auth.Limiter.Allow("signup:user:"+uid, LimitCreatePerUser.N, LimitCreatePerUser.Window) {
		return 0, apperr.ErrRateLimited
	}
	if !u.Email.Valid || !u.EmailVerifiedAt.Valid {
		return 0, ErrEmailNotVerified
	}
	if !in.AcceptTerms {
		return 0, ErrTermsRequired
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" {
		return 0, apperr.BadRequest("validation_failed", "name is required")
	}
	zones, ok := Timezones[in.Country]
	if !ok {
		return 0, apperr.BadRequest("validation_failed", "country not supported")
	}
	if in.Timezone == "" {
		in.Timezone = zones[0]
	}
	if !contains(zones, in.Timezone) {
		return 0, ErrTimezoneInvalid
	}
	if !ValidSlug(in.Slug) {
		return 0, ErrSlugInvalid
	}
	if err := s.Auth.Captcha.Verify(ctx, in.TurnstileToken, ip); err != nil {
		return 0, err
	}
	now := s.now()
	var gymID uint64
	err := database.InTx(ctx, s.DB, func(_ *sql.Tx, q *store.Queries) error {
		// Lock the user row so two parallel registrations cannot pass the limit together.
		if _, err := q.LockUser(ctx, u.ID); err != nil {
			return err
		}
		n, err := q.CountGymsCreatedBy(ctx, sql.NullInt64{Int64: int64(u.ID), Valid: true})
		if err != nil {
			return err
		}
		if n >= MaxSchoolsPerUser {
			return ErrSchoolLimit
		}
		id, err := q.CreateSelfGym(ctx, store.CreateSelfGymParams{
			Slug: in.Slug, Name: in.Name, Country: store.GymsCountry(in.Country), Timezone: in.Timezone,
			Color: platform.DefaultColor, CreatedBy: sql.NullInt64{Int64: int64(u.ID), Valid: true},
		})
		if database.IsDuplicate(err) {
			return errSlugTaken
		}
		if err != nil {
			return err
		}
		gymID = uint64(id)
		name, err := q.GetUserIdentityName(ctx, u.ID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		mid, err := q.CreateMembership(ctx, store.CreateMembershipParams{
			GymID: gymID, UserID: u.ID, Role: store.MembershipsRoleAdmin, FullName: truncate(name.String, 120),
		})
		if err != nil {
			return err
		}
		if err := q.MarkUserMembershipsFirstLogin(ctx, store.MarkUserMembershipsFirstLoginParams{
			FirstLoginAt: sql.NullTime{Time: now, Valid: true}, UserID: u.ID,
		}); err != nil {
			return err
		}
		if _, err := q.InsertLegalAcceptance(ctx, store.InsertLegalAcceptanceParams{
			UserID: u.ID, GymID: sql.NullInt64{Int64: int64(gymID), Valid: true},
			TermsVersion: TermsVersion, PrivacyVersion: PrivacyVersion, AcceptedAt: now,
		}); err != nil {
			return err
		}
		return q.InsertAudit(ctx, store.InsertAuditParams{
			GymID: sql.NullInt64{Int64: int64(gymID), Valid: true}, ActorUserID: sql.NullInt64{Int64: int64(u.ID), Valid: true},
			Action: "gym.register", Entity: "gym", EntityID: sql.NullInt64{Int64: int64(gymID), Valid: true},
			Data: auditData(in, mid),
		})
	})
	if errors.Is(err, errSlugTaken) {
		sg, serr := suggest(ctx, store.New(s.DB), in.Slug, in.Name, in.Country)
		if serr != nil {
			return 0, serr
		}
		return 0, ErrSlugTaken.WithDetails(map[string]any{"suggestions": sg})
	}
	if err != nil {
		return 0, err
	}
	return gymID, nil
}

var errSlugTaken = errors.New("slug taken")

func auditData(in NewSchool, membershipID int64) json.RawMessage {
	b, _ := json.Marshal(map[string]any{
		"slug": in.Slug, "name": in.Name, "country": in.Country, "timezone": in.Timezone,
		"admin_membership_id": membershipID, "terms_version": TermsVersion, "privacy_version": PrivacyVersion,
	})
	return b
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func truncate(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > n {
		r = r[:n]
	}
	return string(r)
}
