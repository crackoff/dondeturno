// Package apitest runs the full HTTP handler (middleware, validation, handlers) against a test database.
//
//	env := apitest.New(t)
//	g := testdb.Gym(t, env.DB, "gym-a", "Gym A")
//	u := testdb.User(t, env.DB, "+59899111222")
//	testdb.Member(t, env.DB, g.ID, u.ID, store.MembershipsRoleAdmin, "Ana")
//	tok := env.Login(u.ID)
//	res := env.Do("GET", "/api/v1/admin/gym-a/students", nil, tok)
//	res.Expect(t, 200)
package apitest

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/api"
	"dondeturno/internal/auth"
	"dondeturno/internal/config"
	"dondeturno/internal/httpserver"
	"dondeturno/internal/store"
	"dondeturno/internal/testdb"
)

// Env is a running test app.
type Env struct {
	T       testing.TB
	DB      *sql.DB
	Config  config.Config
	Auth    *auth.Service
	Server  *api.Server
	Handler http.Handler
	Clock   *Clock
}

// Clock is a settable time source (starts at the real time).
type Clock struct {
	mu sync.Mutex
	t  time.Time
}

// Now returns the clock time.
func (c *Clock) Now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }

// Advance moves the clock forward.
func (c *Clock) Advance(d time.Duration) { c.mu.Lock(); c.t = c.t.Add(d); c.mu.Unlock() }

// New builds the app on a fresh database. Pass db to share one database between envs (nil = new one).
func New(t testing.TB, db ...*sql.DB) *Env {
	t.Helper()
	var d *sql.DB
	if len(db) > 0 && db[0] != nil {
		d = db[0]
	} else {
		d = testdb.New(t)
	}
	cfg, err := config.Load(func(k string) string {
		switch k {
		case "DT_DB_DSN":
			return "test"
		case "DT_PUBLIC_URL":
			return "http://localhost:8080"
		}
		return ""
	})
	if err != nil {
		t.Fatal(err)
	}
	// Server errors (the real cause behind a 500 "internal") always reach stderr, which go test shows for a
	// failing package; DT_TEST_LOG=1 prints every log line.
	log := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError}))
	if os.Getenv("DT_TEST_LOG") != "" {
		log = slog.New(slog.NewTextHandler(os.Stderr, nil))
	}
	clock := &Clock{t: time.Now().UTC().Truncate(time.Millisecond)}
	a := &auth.Service{DB: d, Config: cfg, Limiter: auth.NewLimiter(clock.Now), Now: clock.Now}
	srv := &api.Server{Config: cfg, DB: d, Auth: a, Alert: alert.Log{Logger: log}, Logger: log}
	h, err := httpserver.Handler(cfg, log, a, srv)
	if err != nil {
		t.Fatal(err)
	}
	return &Env{T: t, DB: d, Config: cfg, Auth: a, Server: srv, Handler: h, Clock: clock}
}

// Login creates a session for the user directly in the database and returns the cookie value.
func (e *Env) Login(userID uint64) string {
	e.T.Helper()
	tok := auth.NewSessionToken()
	now := e.Clock.Now()
	_, err := store.New(e.DB).CreateAuthSession(context.Background(), store.CreateAuthSessionParams{
		UserID: userID, TokenHash: auth.HashSessionToken(tok), CreatedAt: now, LastSeenAt: now,
		ExpiresAt: now.Add(auth.SessionTTL), UserAgent: "apitest",
	})
	if err != nil {
		e.T.Fatal(err)
	}
	return tok
}

// Response is a recorded response.
type Response struct {
	Status int
	Header http.Header
	Body   []byte
}

// Do sends a request. body is JSON-encoded unless it is nil or []byte; session is the dt_session value ("" = none).
func (e *Env) Do(method, path string, body any, session string, headers ...string) *Response {
	e.T.Helper()
	var rd io.Reader
	switch b := body.(type) {
	case nil:
	case []byte:
		rd = bytes.NewReader(b)
	default:
		buf, err := json.Marshal(b)
		if err != nil {
			e.T.Fatal(err)
		}
		rd = bytes.NewReader(buf)
	}
	req := httptest.NewRequest(method, path, rd)
	req.RemoteAddr = "192.0.2.10:1234"
	if rd != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	if session != "" {
		req.AddCookie(&http.Cookie{Name: auth.CookieName, Value: session})
	}
	rec := httptest.NewRecorder()
	e.Handler.ServeHTTP(rec, req)
	return &Response{Status: rec.Code, Header: rec.Header(), Body: rec.Body.Bytes()}
}

// Expect fails the test unless the status matches; returns the response for chaining.
func (r *Response) Expect(t testing.TB, status int) *Response {
	t.Helper()
	if r.Status != status {
		t.Fatalf("status %d, want %d; body: %s", r.Status, status, r.Body)
	}
	return r
}

// ErrorCode returns error.code of an error body ("" if none).
func (r *Response) ErrorCode() string {
	var e struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	_ = json.Unmarshal(r.Body, &e)
	return e.Error.Code
}

// ExpectError checks status and error code.
func (r *Response) ExpectError(t testing.TB, status int, code string) *Response {
	t.Helper()
	if r.Status != status || r.ErrorCode() != code {
		t.Fatalf("got %d %q, want %d %q; body: %s", r.Status, r.ErrorCode(), status, code, r.Body)
	}
	return r
}

// JSON decodes the body into v.
func (r *Response) JSON(t testing.TB, v any) {
	t.Helper()
	if err := json.Unmarshal(r.Body, v); err != nil {
		t.Fatalf("decode %s: %v", r.Body, err)
	}
}

// Cookie returns the Set-Cookie of the given name, or nil.
func (r *Response) Cookie(name string) *http.Cookie {
	for _, c := range (&http.Response{Header: r.Header}).Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}
