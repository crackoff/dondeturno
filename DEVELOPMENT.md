# DondeTurno — backend development

Spec: `docs/ARCHITECTURE.md`. API contract: `api/openapi.yaml` (source of truth). Nothing is installed system-wide:
codegen tools are `tool` entries in `go.mod`, run with `go tool`; the database is `dondeturno_dev` on the server.

## Layout

| Path | What |
|---|---|
| `cmd/dondeturno/` | binary: `serve` (default), `migrate`, `backup`, `grant-owner <country> <phone>`, `seed` |
| `api/openapi.yaml`, `api/oapi-codegen.yaml` | contract + codegen config |
| `internal/api/` | `gen.go` (generated, never edit), `server.go`, `auth.go`, one file of handlers per area |
| `db/migrations/` | goose SQL, embedded (`db/db.go`), run on start under `GET_LOCK` |
| `db/queries/` | sqlc queries, one file per area; `db/sqlc.yaml` |
| `internal/store/` | sqlc output (generated, never edit) |
| `internal/auth/` | links, sessions, rate limits, authorization middleware, `IssueInvite` |
| `internal/sms/` | `Sender`, console + Twilio senders, outbox worker, SMS texts |
| `internal/jobs/` | job runner (`GET_LOCK('<db>:jobs')`) + job registrations |
| `internal/httpserver/` | router, middleware (security headers, CSP, CSRF, real IP, logs), OpenAPI request validation |
| `internal/web/` | embedded SPA: `dist/` comes from the Vite build (CI artifact); without it `dist_placeholder.html` is served. Do not leave an empty `dist/` (embed fails) |
| `internal/devseed/` | pluggable dev seed |
| `internal/apperr/` | API error type and writer |
| `internal/phone/` | phone parsing (allowed countries constant) |
| `internal/testdb/`, `internal/apitest/` | test database per run, full-stack HTTP test env |

## Run locally

```bash
scripts/tunnel.sh --bg                        # dev DB tunnel on 127.0.0.1:3307 (no-op if already up)
set -a; . ./.env.dev; set +a                  # DT_* settings (mode 600, keep out of git)
go run ./cmd/dondeturno seed                  # migrate + demo data (idempotent)
go run ./cmd/dondeturno                       # API + SPA on :8080, health on 127.0.0.1:8081
```

Frontend dev: run Vite with a proxy of `/api` to `http://localhost:8080`, and start the backend with
`DT_PUBLIC_URL=http://localhost:5173` so SMS links open the Vite app. Origins on `localhost`/`127.0.0.1` pass the CSRF
check outside production. The cookie has no `Secure` flag on plain-HTTP dev.

Sign in (SMS sender `console` logs the message with the full link):

```bash
curl -si -X POST localhost:8080/api/v1/auth/request-link -H 'Content-Type: application/json' -d '{"country":"UY","phone":"099 123 456","locale":"es"}'
# log: "SMS (console)" … body "Tu link para entrar a DondeTurno: http://localhost:8080/l/QHEQESPG …"
curl -si -c jar -X POST localhost:8080/api/v1/auth/redeem -H 'Content-Type: application/json' -d '{"code":"QHEQESPG"}'
curl -s -b jar localhost:8080/api/v1/me
```

Seed people (gym `nautico-ribera`, "Náutico Ribera", UY, `America/Montevideo`, `#0A6E69`):

| Who | Phone |
|---|---|
| Platform owner | +598 99 000 001 |
| Admin Lucía Méndez | +598 99 500 100 |
| Teacher Martín Acosta | +598 99 500 120 |
| Student Laura Martín | +598 99 123 456 |
| Students from `design/` | Ana Torres, Bruno Díaz, Carla Ruiz (hold), Diego Pérez, Elena Gómez, Facundo Silva (AR, hold), Gabriela Romero (BR), Hernán López, Martina Sosa (never logged in) |

Rate limits are in memory: restart the server to reset them (request-link: 3/phone/h, 10/IP/h; redeem: 10/IP/10 min).

## Tests

```bash
go test ./...            # needs the tunnel
go vet ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o dondeturno ./cmd/dondeturno
```

- Every `testdb.Open`/`testdb.New` creates `dondeturno_test_<random>`, migrates and drops it, so sessions can run tests
  at the same time. The DSN comes from `DT_TEST_DSN` or `.env.dev`. The DB user may only touch `dondeturno_dev` and
  `dondeturno\_test\_%`.
- Each query crosses the tunnel (~100 ms): open one database per package in `TestMain` (see
  `internal/auth/auth_test.go`), keep test data apart with unique phones/slugs, and use `t.Parallel()`.
- Full-stack tests: `env := apitest.New(t, sharedDB)`; create rows with `testdb.Gym/User/Member`; `tok := env.Login(userID)`;
  `env.Do("POST", "/api/v1/…", body, tok).ExpectError(t, 409, "session_full")`. `env.Clock.Advance(…)` moves the auth clock
  (token expiry, sliding sessions, rate-limit windows).
- Cross-tenant: for every admin endpoint add cases like `internal/auth/tenant_test.go` (other gym → 404 `gym_not_found`;
  ids of another gym's rows → 404 of that entity).
- `DT_TEST_LOG=1` prints server logs in apitest.

## Code generation

```bash
go generate ./internal/api   # api/openapi.yaml → internal/api/gen.go (oapi-codegen strict server, std net/http)
go generate ./db             # db/queries/*.sql + migrations → internal/store (sqlc, MySQL engine)
```

sqlc rewrites all of `internal/store` from all query files; two sessions regenerating at the same time get the same
output as long as both query files are on disk.

## Adding an endpoint's logic (phase 2)

1. Replace the stub in your area file (`internal/api/student.go`, `admin_activities.go`, `admin_schedules.go`,
   `admin_sessions.go`, `admin_students.go`, `admin_staff.go`, `platform.go`, `me_photo.go`). Keep rules in a domain
   package (`internal/booking`, `internal/schedule`, `internal/people`, `internal/platform`, `internal/media`) that takes
   `*sql.Tx` / `*store.Queries`; handlers stay thin.
2. The gym comes only from `a := auth.MustGym(ctx)` (`a.GymID()`, `a.MembershipID()`, `a.IsAdmin()`, `a.Gym`); the user
   from `auth.MustUser(ctx)`. Never read `gym_id` from the request. Load child rows with `WHERE gym_id = ? AND id = ?` and
   answer the entity's 404 code when missing.
3. Errors: return `apperr.NotFound("session_not_found", "…")`, `apperr.Conflict("session_full", "…")`,
   `apperr.Conflict("confirmation_required", "…").WithDetails(map[string]any{"future_bookings": n})`, etc. The codes are
   listed in each operation's description in `api/openapi.yaml`; add new ones there first. Any other error → 500 `internal`.
4. Requests are already validated against the spec (required fields, enums, patterns, min/max) before your handler;
   a wrong `country` in a phone pair answers `400 phone_country_not_supported`.
5. Phones: `auth.ParsePhone(string(body.Phone.Country), body.Phone.Phone)` → E.164 or the API error. Create/find users
   with `q.UpsertUserByPhone` (returns the id).
6. Invites (students, staff, platform first admin, "Reenviar link"): inside the same transaction call
   `s.Auth.IssueInvite(ctx, q, auth.Invite{UserID, Phone, GymID, GymName, Role})`; it revokes older unused invites,
   creates the 7-day token and queues the Spanish SMS. Then `q.SetMembershipInvited`.
7. Authorization is already done by path in `auth.AuthorizeMiddleware`: `/gyms/{slug}` = student membership,
   `/admin/{slug}` = admin or teacher, `/students/{id}/hold|unhold` and `/staff*` = admin, `/platform` = owner,
   suspended gym → 403 `gym_suspended`.
8. Transactions: `database.InTx(ctx, s.DB, func(tx *sql.Tx, q *store.Queries) error { … })`. Booking locks follow §7
   (`q.LockUser`, then the session row `FOR UPDATE`).
9. Audit log (hold/unhold, student create/edit, session cancel, gym suspend): `q.InsertAudit`.

## Adding queries

New file `db/queries/<area>.sql`, then `go generate ./db`. Every gym-data query takes `gym_id`. Use
`sqlc.embed(t)` for joins, `:execlastid` for inserts. Type mapping: `BIGINT UNSIGNED` → `uint64` (nullable →
`sql.NullInt64`), `DATE`/`DATETIME` → `time.Time` (UTC), `TIME` → `string` (`"08:00:00"`), `ENUM` → generated types
(`store.SessionsStatusScheduled`, …).

## Schema notes

The schema in `db/migrations/00001_init.sql` is the whole of §6.2; phase 2 should not need migrations (if one is truly
needed: a new `0000N_name.sql`, never edit a deployed one). Beyond §6.2 it has:
`session_templates.expanded_until`, `sessions.occurrence_date` (+ `UNIQUE (template_id, occurrence_date)` for
idempotent expansion), `sessions.overridden` (occurrence edited on its own), `sessions.cancelled_at`,
`sms_outbox.sent_at`, `created_at`/`updated_at` columns, and `bookings (membership_id, user_id)`
→ `memberships (id, user_id)` so a booking's user always matches its membership.
A template cannot be deleted while sessions reference it (composite FK, no `SET NULL`): delete its future sessions and
set `template_id = NULL` on past ones first. Times are UTC; local time + gym timezone → UTC is computed in Go.

## Jobs

Add `internal/jobs/<name>.go` with `func init() { Register(func(d Deps) Job { return Job{Name, Every, Run} }) }`.
Only the process holding `GET_LOCK('<database>:jobs')` runs jobs (lock names include the database because the MariaDB
server is shared by production, dev and tests). `Server.Jobs.Trigger("name")` runs a job now. `DT_DISABLE_JOBS=1` turns
jobs off. Registered now: `sms_outbox` (every 3 s, 5 attempts, backoff 30 s / 2 min / 10 min / 30 min).

## Seed

Add `internal/devseed/<area>.go` with `func init() { Register(Step{Name, Order: 20, Run}) }`. Steps run in one
transaction after the core step (Order 10), must be idempotent, and can use `e.Gym`, `e.Admin`, `e.Teacher`,
`e.Students["Ana Torres"]`, `e.StudentList`.

## HTTP rules (for the SPA too)

- API base `/api/v1`; paths in `api/openapi.yaml` are relative to it (`servers: [{url: /api/v1}]`).
- Mutations with a body must send `Content-Type: application/json` (`PUT /me/photo`, `PUT /admin/{slug}/logo`: `multipart/form-data`), else 415;
  a foreign `Origin` → 403. Bodies are capped at 64 KB (photo 2 MB).
- Errors: `{"error":{"code","message","details"?}}`; unknown `/api` paths → 404 `not_found` (401 first if signed out).
- CSP: `default-src 'self'`, images also from `DT_MEDIA_URL`, inline styles allowed, no inline scripts, no external
  fonts — the SPA must self-host fonts. With Turnstile on, scripts and frames also from `challenges.cloudflare.com`;
  with `DT_PADDLE_CLIENT_TOKEN` set, Paddle's checkout (`cdn.paddle.com`, `*.paddle.com`).
- SPA: `/assets/*` cached 1 year, `index.html` no-cache, unknown non-file paths → `index.html`.

## Config (env)

`DT_ENV` (development|production), `DT_PUBLIC_URL`, `DT_LISTEN` (:8080), `DT_HEALTH_LISTEN` (127.0.0.1:8081),
`DT_TLS_CERT`/`DT_TLS_KEY` (HTTPS when set), `DT_TLS_CLIENT_CA` (requires and verifies client certs: Cloudflare
Authenticated Origin Pulls), `DT_DB_DSN`, `DT_SMS_PROVIDER` (console|twilio), `DT_TWILIO_ACCOUNT_SID`,
`DT_TWILIO_AUTH_TOKEN`, `DT_TWILIO_FROM` (number or `MG…` Messaging Service SID), `DT_R2_*`, `DT_MEDIA_URL`,
`DT_ALERT_TELEGRAM_TOKEN`, `DT_ALERT_TELEGRAM_CHAT`, `DT_BACKUP_DIR`, `DT_LOG_LEVEL`, `DT_DISABLE_JOBS`,
`DT_GOOGLE_CLIENT_ID`/`DT_GOOGLE_CLIENT_SECRET` (Google sign-in for school staff; unset = no Google button),
`DT_RESEND_API_KEY` (school sign-in emails; unset = the link is logged; in production email sign-in is off), `DT_EMAIL_FROM`,
`DT_TURNSTILE_SITE_KEY`/`DT_TURNSTILE_SECRET` (bot check; unset = off; in production registration and email links are off).
`DT_PADDLE_ENV` (sandbox|production), `DT_PADDLE_CLIENT_TOKEN`, `DT_PADDLE_PRICE_ID`, `DT_PADDLE_API_KEY`,
`DT_PADDLE_WEBHOOK_SECRET`, `DT_PADDLE_API_BASE` (see ARCHITECTURE.md §17). Sandbox price for `.env.dev`:
`DT_PADDLE_PRICE_ID=pri_01m9h78mjt5r6kfers8ptxme2t`.
Production requires TLS + client CA and Twilio (without Resend or Turnstile the matching school sign-in features are off), and takes the client IP from `CF-Connecting-IP`.
Whatever the DSN says, connections use `time_zone='+00:00'`, `parseTime`, `loc=UTC`, `utf8mb4_unicode_520_ci`.
