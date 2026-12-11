package billing_test

// The paid logo through the full HTTP stack: checkout data, Paddle webhooks, upload, display, cancel, portal.

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apitest"
	"dondeturno/internal/billing"
	"dondeturno/internal/media"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

var sharedDB *sql.DB

func TestMain(m *testing.M) {
	db, cleanup, err := testdb.Open(context.Background())
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	sharedDB = db
	code := m.Run()
	cleanup()
	os.Exit(code)
}

var seq atomic.Int64

const secret = "pdl_ntfset_test"

// fakePaddle answers the three API calls the app makes.
type fakePaddle struct {
	mu   sync.Mutex
	subs map[string]map[string]any
	srv  *httptest.Server
	t    *testing.T
}

func newFakePaddle(t *testing.T) *fakePaddle {
	f := &fakePaddle{subs: map[string]map[string]any{}, t: t}
	f.srv = httptest.NewServer(http.HandlerFunc(f.serve))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakePaddle) set(s map[string]any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.subs[s["id"].(string)] = s
}

func (f *fakePaddle) serve(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.Header.Get("Authorization") != "Bearer pdl_sdbx_apikey_test" {
		http.Error(w, `{"error":{"code":"authentication_missing"}}`, 403)
		return
	}
	write := func(v any) { _ = json.NewEncoder(w).Encode(map[string]any{"data": v}) }
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	switch {
	case r.Method == "GET" && len(parts) == 2 && parts[0] == "subscriptions":
		if s, ok := f.subs[parts[1]]; ok {
			write(s)
			return
		}
	case r.Method == "POST" && len(parts) == 3 && parts[0] == "subscriptions" && parts[2] == "cancel":
		s, ok := f.subs[parts[1]]
		if !ok {
			break
		}
		var body map[string]string
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["effective_from"] != "next_billing_period" {
			f.t.Errorf("cancel effective_from %q", body["effective_from"])
		}
		if s["scheduled_change"] != nil { // what Paddle answers for a second cancel
			w.WriteHeader(400)
			_, _ = w.Write([]byte(`{"error":{"code":"subscription_locked_pending_changes"}}`))
			return
		}
		period := s["current_billing_period"].(map[string]any)
		s["scheduled_change"] = map[string]any{"action": "cancel", "effective_at": period["ends_at"]}
		s["updated_at"] = time.Now().UTC().Format(time.RFC3339Nano)
		write(s)
		return
	case r.Method == "POST" && len(parts) == 3 && parts[0] == "customers" && parts[2] == "portal-sessions":
		write(map[string]any{"id": "cpls_1", "urls": map[string]any{"general": map[string]any{
			"overview": "https://customer-portal.paddle.com/cpl_1?action=overview&token=" + parts[1]}}})
		return
	}
	w.WriteHeader(404)
	_, _ = w.Write([]byte(`{"error":{"code":"entity_not_found"}}`))
}

func subscription(id, status string, updated time.Time, periodEnd *time.Time, customData map[string]string) map[string]any {
	s := map[string]any{
		"id": id, "status": status, "customer_id": "ctm_01test", "updated_at": updated.Format(time.RFC3339Nano),
		"custom_data": customData, "current_billing_period": nil, "scheduled_change": nil, "canceled_at": nil,
	}
	if periodEnd != nil {
		s["current_billing_period"] = map[string]any{"starts_at": updated.Format(time.RFC3339Nano), "ends_at": periodEnd.Format(time.RFC3339Nano)}
	}
	if status == "canceled" {
		s["canceled_at"] = updated.Format(time.RFC3339Nano)
	}
	return s
}

func pngLogo(t *testing.T) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 600, 600))
	for i := 0; i < 600; i++ {
		img.Set(i, i, color.NRGBA{14, 42, 71, 255})
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestLogoFlow(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	paddle := newFakePaddle(t)
	cfg := env.Config
	cfg.PaddleClientToken, cfg.PaddlePriceID = "test_token", "pri_01m9h78mjt5r6kfers8ptxme2t"
	cfg.PaddleAPIKey, cfg.PaddleAPIBase, cfg.PaddleWebhookSecret = "pdl_sdbx_apikey_test", paddle.srv.URL, secret
	env.Server.Config = cfg
	log := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError}))
	env.Server.Billing = billing.New(env.DB, cfg, log)
	local := &media.Local{Dir: t.TempDir()}
	env.Server.Media = local

	n := seq.Add(1)
	slug := fmt.Sprintf("logo-gym-%d", n)
	g := testdb.Gym(t, env.DB, slug, "Náutico Ribera")
	other := testdb.Gym(t, env.DB, fmt.Sprintf("logo-other-%d", n), "Otra escuela")
	admin := testdb.User(t, env.DB, fmt.Sprintf("+5989955%04d", n))
	teacher := testdb.User(t, env.DB, fmt.Sprintf("+5989956%04d", n))
	student := testdb.User(t, env.DB, fmt.Sprintf("+5989957%04d", n))
	owner := testdb.User(t, env.DB, fmt.Sprintf("+5989958%04d", n))
	testdb.Member(t, env.DB, g.ID, admin.ID, store.MembershipsRoleAdmin, "Lucía Méndez")
	testdb.Member(t, env.DB, g.ID, teacher.ID, store.MembershipsRoleTeacher, "Martín Acosta")
	testdb.Member(t, env.DB, g.ID, student.ID, store.MembershipsRoleStudent, "Ana Torres")
	ctx := context.Background()
	if err := store.New(env.DB).SetUserPlatformOwner(ctx, store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: owner.ID}); err != nil {
		t.Fatal(err)
	}
	adminTok, teacherTok, studentTok, ownerTok := env.Login(admin.ID), env.Login(teacher.ID), env.Login(student.ID), env.Login(owner.ID)
	base := "/api/v1/admin/" + slug

	school := func() api.School {
		t.Helper()
		var s api.School
		env.Do("GET", base+"/school", nil, adminTok).Expect(t, 200).JSON(t, &s)
		return s
	}
	studentLogo := func() *string {
		t.Helper()
		var me api.Me
		env.Do("GET", "/api/v1/me", nil, studentTok).Expect(t, 200).JSON(t, &me)
		return me.Memberships[0].Gym.LogoUrl
	}
	platformLogo := func() api.PlatformGym {
		t.Helper()
		var list api.PlatformGymList
		env.Do("GET", "/api/v1/platform/gyms", nil, ownerTok).Expect(t, 200).JSON(t, &list)
		for _, pg := range list.Gyms {
			if pg.Id == int64(g.ID) {
				return pg
			}
		}
		t.Fatal("gym not in the platform list")
		return api.PlatformGym{}
	}
	hook := func(eventID, eventType string, data any) *apitest.Response {
		t.Helper()
		body, _ := json.Marshal(map[string]any{
			"event_id": eventID, "event_type": eventType, "occurred_at": time.Now().UTC().Format(time.RFC3339Nano),
			"notification_id": "ntf_" + eventID, "data": data,
		})
		ts := time.Now().Unix()
		return env.Do("POST", "/webhooks/paddle", body, "", "Paddle-Signature", fmt.Sprintf("ts=%d;h1=%s", ts, signature(secret, ts, body)))
	}
	upload := func(data []byte) *apitest.Response {
		var b bytes.Buffer
		w := multipart.NewWriter(&b)
		fw, _ := w.CreateFormFile("logo", "logo.png")
		fw.Write(data)
		w.Close()
		return env.Do("PUT", base+"/logo", b.Bytes(), adminTok, "Content-Type", w.FormDataContentType())
	}

	// Public Paddle.js settings.
	var bc api.BillingConfig
	env.Do("GET", "/api/v1/billing/config", nil, "").Expect(t, 200).JSON(t, &bc)
	if !bc.Enabled || bc.Environment != api.Sandbox || bc.ClientToken == nil || *bc.ClientToken != "test_token" || *bc.PriceId != cfg.PaddlePriceID {
		t.Fatalf("billing config %+v", bc)
	}

	// Before paying: optional logo, signed checkout data, admin only, no upload.
	s := school()
	if s.Logo.State != api.LogoStateNone || s.Gym.LogoUrl != nil || s.Checkout == nil ||
		s.Checkout.CustomData["gym_id"] != fmt.Sprint(g.ID) || s.Checkout.CustomData["user_id"] != fmt.Sprint(admin.ID) || s.Checkout.CustomData["dt_sig"] == "" {
		t.Fatalf("locked %+v", s)
	}
	env.Do("GET", base+"/school", nil, teacherTok).ExpectError(t, 403, "forbidden")
	env.Do("POST", base+"/logo/cancel", nil, teacherTok).ExpectError(t, 403, "forbidden")
	upload(pngLogo(t)).ExpectError(t, 409, "logo_not_paid")
	env.Do("POST", base+"/logo/cancel", nil, adminTok).ExpectError(t, 409, "subscription_not_found")
	env.Do("POST", base+"/logo/portal", nil, adminTok).ExpectError(t, 409, "subscription_not_found")

	// Webhooks must be signed.
	env.Do("POST", "/webhooks/paddle", []byte(`{"event_id":"evt_x","event_type":"subscription.created","data":{}}`), "",
		"Paddle-Signature", fmt.Sprintf("ts=%d;h1=%s", time.Now().Unix(), strings.Repeat("0", 64))).Expect(t, 401)

	// A forged gym in customData is ignored (acknowledged, nothing saved).
	forged := map[string]string{"gym_id": fmt.Sprint(other.ID), "user_id": fmt.Sprint(admin.ID), "dt_sig": s.Checkout.CustomData["dt_sig"]}
	end := time.Now().UTC().AddDate(1, 0, 0).Truncate(time.Millisecond)
	t0 := time.Now().UTC().Truncate(time.Millisecond)
	hook(fmt.Sprintf("evt_forged_%d", n), "subscription.created", subscription(fmt.Sprintf("sub_forged_%d", n), "active", t0, &end, forged)).Expect(t, 200)
	if subs, _ := store.New(env.DB).ListGymSubscriptions(ctx, other.ID); len(subs) != 0 {
		t.Fatalf("forged subscription saved: %+v", subs)
	}

	// Paid: subscription.created with the checkout's customData turns the logo on.
	subID := fmt.Sprintf("sub_%d", n)
	created := subscription(subID, "active", t0, &end, s.Checkout.CustomData)
	paddle.set(created)
	evt := fmt.Sprintf("evt_created_%d", n)
	hook(evt, "subscription.created", created).Expect(t, 200)
	hook(evt, "subscription.created", created).Expect(t, 200) // retried delivery: processed once
	var events int
	if err := env.DB.QueryRow("SELECT COUNT(*) FROM paddle_events WHERE event_id = ?", evt).Scan(&events); err != nil || events != 1 {
		t.Fatalf("events %d %v", events, err)
	}
	s = school()
	if s.Logo.State != api.LogoStateActive || s.Logo.PaidUntil == nil || !s.Logo.PaidUntil.Equal(end) || s.Logo.CancelAtPeriodEnd || s.Logo.ImageUrl != nil {
		t.Fatalf("active %+v", s.Logo)
	}

	// Upload while paid: re-encoded as JPEG, shown to students and in the panel.
	upload([]byte("not an image")).ExpectError(t, 400, "logo_invalid")
	upload(make([]byte, media.MaxPhotoBytes+1)).ExpectError(t, 413, "logo_too_large")
	upload(pngLogo(t)).Expect(t, 200).JSON(t, &s)
	if s.Logo.ImageUrl == nil || s.Gym.LogoUrl == nil || *s.Gym.LogoUrl != *s.Logo.ImageUrl {
		t.Fatalf("after upload %+v", s)
	}
	key := strings.TrimPrefix(*s.Logo.ImageUrl, cfg.MediaURL+"/")
	if stored, err := local.Read(key); err != nil {
		t.Fatal(err)
	} else if _, f, _ := image.DecodeConfig(bytes.NewReader(stored)); f != "jpeg" {
		t.Fatalf("stored %s", f)
	}
	if u := studentLogo(); u == nil || *u != *s.Logo.ImageUrl {
		t.Fatalf("student sees %v", u)
	}
	if pg := platformLogo(); pg.Logo.State != api.LogoStateActive || pg.LogoUrl == nil || pg.Logo.PaidUntil == nil {
		t.Fatalf("platform %+v", pg.Logo)
	}

	// An older payload arriving late does not overwrite the newer state.
	stale := subscription(subID, "past_due", t0.Add(-time.Minute), &end, s.Checkout.CustomData)
	hook(fmt.Sprintf("evt_stale_%d", n), "subscription.updated", stale).Expect(t, 200)
	if s = school(); s.Logo.PastDue {
		t.Fatalf("stale payload applied %+v", s.Logo)
	}

	// Cancel the renewal: Paddle schedules it; the logo stays until the period end.
	env.Do("POST", base+"/logo/cancel", nil, adminTok).Expect(t, 200).JSON(t, &s)
	if s.Logo.State != api.LogoStateActive || !s.Logo.CancelAtPeriodEnd || s.Gym.LogoUrl == nil {
		t.Fatalf("canceling %+v", s.Logo)
	}
	env.Do("POST", base+"/logo/cancel", nil, adminTok).ExpectError(t, 409, "subscription_not_renewing")
	var portal api.LogoPortal
	env.Do("POST", base+"/logo/portal", nil, adminTok).Expect(t, 200).JSON(t, &portal)
	if !strings.HasPrefix(portal.Url, "https://customer-portal.paddle.com/") || !strings.HasSuffix(portal.Url, "ctm_01test") {
		t.Fatalf("portal %q", portal.Url)
	}

	// Canceled (period over, or a refund canceled it): the logo hides, the image is kept.
	t1 := time.Now().UTC().Add(time.Minute).Truncate(time.Millisecond)
	canceled := subscription(subID, "canceled", t1, nil, s.Checkout.CustomData)
	hook(fmt.Sprintf("evt_canceled_%d", n), "subscription.canceled", canceled).Expect(t, 200)
	s = school()
	if s.Logo.State != api.LogoStateLapsed || s.Logo.LapsedAt == nil || s.Gym.LogoUrl != nil || s.Logo.ImageUrl == nil {
		t.Fatalf("lapsed %+v / %+v", s.Logo, s.Gym)
	}
	if u := studentLogo(); u != nil {
		t.Fatalf("student still sees the logo %s", *u)
	}
	if pg := platformLogo(); pg.Logo.State != api.LogoStateLapsed || pg.LogoUrl != nil || pg.Logo.LapsedAt == nil {
		t.Fatalf("platform lapsed %+v", pg.Logo)
	}
	upload(pngLogo(t)).ExpectError(t, 409, "logo_not_paid")

	// Renewal through a new checkout: transaction.completed loads the new subscription from the API.
	sub2 := fmt.Sprintf("sub_renew_%d", n)
	t2 := t1.Add(time.Minute)
	paddle.set(subscription(sub2, "active", t2, &end, s.Checkout.CustomData))
	hook(fmt.Sprintf("evt_txn_%d", n), "transaction.completed", map[string]any{"id": "txn_1", "status": "completed", "subscription_id": sub2}).Expect(t, 200)
	if s = school(); s.Logo.State != api.LogoStateActive || s.Gym.LogoUrl == nil {
		t.Fatalf("renewed %+v", s.Logo)
	}

	// Paddle already has a cancel scheduled that was never saved here (the save failed): canceling again
	// takes Paddle's state instead of failing.
	scheduled := subscription(sub2, "active", t2.Add(30*time.Second), &end, s.Checkout.CustomData)
	scheduled["scheduled_change"] = map[string]any{"action": "cancel", "effective_at": end.Format(time.RFC3339Nano)}
	paddle.set(scheduled)
	env.Do("POST", base+"/logo/cancel", nil, adminTok).Expect(t, 200).JSON(t, &s)
	if s.Logo.State != api.LogoStateActive || !s.Logo.CancelAtPeriodEnd {
		t.Fatalf("already scheduled %+v", s.Logo)
	}

	// A refund (adjustment) reloads the subscription: canceled in Paddle → lapsed again.
	paddle.set(subscription(sub2, "canceled", t2.Add(time.Minute), nil, s.Checkout.CustomData))
	hook(fmt.Sprintf("evt_adj_%d", n), "adjustment.updated", map[string]any{"id": "adj_1", "action": "refund", "status": "approved", "subscription_id": sub2}).Expect(t, 200)
	if s = school(); s.Logo.State != api.LogoStateLapsed {
		t.Fatalf("refunded %+v", s.Logo)
	}

	// Delete the kept image ("borrala").
	env.Do("DELETE", base+"/logo", nil, adminTok).Expect(t, 200).JSON(t, &s)
	if s.Logo.ImageUrl != nil || local.Exists(key) {
		t.Fatalf("after delete %+v", s.Logo)
	}

	// Unknown events are acknowledged.
	hook(fmt.Sprintf("evt_other_%d", n), "customer.updated", map[string]any{"id": "ctm_01test"}).Expect(t, 200)
}

func TestUpdateSchool(t *testing.T) {
	t.Parallel()
	env := apitest.New(t, sharedDB)
	n := seq.Add(1)
	slug := fmt.Sprintf("school-edit-%d", n)
	g := testdb.Gym(t, env.DB, slug, "Escuela")
	taken := testdb.Gym(t, env.DB, fmt.Sprintf("school-taken-%d", n), "Otra")
	admin := testdb.User(t, env.DB, fmt.Sprintf("+5989959%04d", n))
	testdb.Member(t, env.DB, g.ID, admin.ID, store.MembershipsRoleAdmin, "Lucía")
	tok := env.Login(admin.ID)

	var s api.School
	newSlug := fmt.Sprintf("school-new-%d", n)
	env.Do("PATCH", "/api/v1/admin/"+slug+"/school", map[string]any{"name": "Náutico Ribera", "slug": newSlug, "color": "#0797d6",
		"country": "AR", "timezone": "America/Argentina/Buenos_Aires"}, tok).Expect(t, 200).JSON(t, &s)
	if s.Gym.Name != "Náutico Ribera" || s.Gym.Slug != newSlug || s.Gym.Color != "#0797D6" || s.Gym.Country != "AR" || s.Checkout != nil {
		t.Fatalf("updated %+v", s)
	}
	env.Do("GET", "/api/v1/admin/"+slug+"/school", nil, tok).ExpectError(t, 404, "gym_not_found")
	env.Do("PATCH", "/api/v1/admin/"+newSlug+"/school", map[string]any{"slug": taken.Slug}, tok).ExpectError(t, 409, "slug_taken")
	env.Do("PATCH", "/api/v1/admin/"+newSlug+"/school", map[string]any{"slug": "admin"}, tok).ExpectError(t, 400, "slug_invalid")
	env.Do("PATCH", "/api/v1/admin/"+newSlug+"/school", map[string]any{"timezone": "Mars/Base"}, tok).ExpectError(t, 400, "timezone_invalid")

	// A class ahead blocks a time zone change (classes are stored in UTC); the same zone still saves.
	res, err := env.DB.Exec(`INSERT INTO activities (gym_id, name, color, default_duration_min, default_capacity) VALUES (?, 'Remo', '#0A6E69', 60, 10)`, g.ID)
	if err != nil {
		t.Fatal(err)
	}
	actID, _ := res.LastInsertId()
	start := time.Now().UTC().AddDate(0, 0, 30)
	res, err = env.DB.Exec(`INSERT INTO schedules (gym_id, name, valid_from, valid_to) VALUES (?, 'Verano', ?, ?)`, g.ID, start.AddDate(0, 0, -40), start.AddDate(0, 0, 40))
	if err != nil {
		t.Fatal(err)
	}
	schedID, _ := res.LastInsertId()
	if _, err := env.DB.Exec(`INSERT INTO sessions (gym_id, schedule_id, activity_id, starts_at, ends_at, capacity) VALUES (?, ?, ?, ?, ?, 10)`,
		g.ID, schedID, actID, start, start.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	env.Do("PATCH", "/api/v1/admin/"+newSlug+"/school", map[string]any{"timezone": "America/Montevideo"}, tok).ExpectError(t, 409, "timezone_has_classes")
	env.Do("PATCH", "/api/v1/admin/"+newSlug+"/school", map[string]any{"timezone": "America/Argentina/Buenos_Aires", "name": "Ribera"}, tok).Expect(t, 200)
}
