# DondeTurno — Architecture

Multi-tenant web app for gym class sign-up. Students book classes from a mobile calendar; gym admins and teachers manage activity types, schedules and students; the platform owner manages gyms. Everything is free except one optional extra: a school can pay a yearly fee through Paddle to show its logo instead of its initials (§17). Login is phone-only through SMS links. Market: Uruguay first, Argentina later.

Status: v1 architecture, 2026-12-08. Design: canvas "DondeTurno — Gym Registration Design".

---

## 1. Decisions at a glance

| Area | Decision |
|---|---|
| Backend | Go 1.27, one static binary (`CGO_ENABLED=0`), stdlib `net/http` router |
| API | REST + JSON under `/api/v1`. OpenAPI 3.1 spec is the source of truth; server stubs by `oapi-codegen` (strict server), client types by `openapi-typescript` |
| Database | **MariaDB 10.11**, database `dondeturno` with its own user |
| DB access | `sqlc` (MySQL engine) + `go-sql-driver/mysql`; migrations with `goose` as a library, embedded in the binary |
| Frontend | React + TypeScript + Vite, TanStack Router + TanStack Query, Tailwind on the design tokens, PWA |
| Delivery of frontend | Built files embedded in the Go binary (`embed.FS`), same origin as the API |
| Tenancy | Shared schema, `gym_id` on every gym-owned row, composite foreign keys |
| Auth | Phone (E.164) + single-use SMS link → opaque session cookie. No passwords, no emails |
| Phones | Uruguay (+598), Argentina (+54) and Brazil (+55) only at launch, country chosen from a dropdown; the allowed list is one constant, so more countries can be added later |
| SMS | Provider behind an interface (Twilio first), sent through a DB outbox |
| Files | Profile photos and school logos in Cloudflare R2 |
| Payments | Paddle Billing, only for the optional yearly school logo: Paddle.js overlay checkout from Paddle's CDN, signed webhooks, a few REST calls with `net/http` (no SDK). Paddle is the seller and invoices the customer (§17) |
| Edge | Cloudflare proxy in front. The Go binary serves HTTPS on 443 itself with a Cloudflare Origin certificate and Authenticated Origin Pulls. No web server, no Docker |
| Runtime | systemd service on a single Linux server |
| Deploy | GitHub Actions builds and tests the binary (with the SPA embedded); `scripts/deploy.sh` downloads that artifact, uploads it and restarts the service |
| Dev tools | `sqlc`, `oapi-codegen` pinned as `tool` entries in `go.mod` and run with `go tool`; frontend deps in `web/node_modules`. Nothing installed system-wide |
| Domain | `dondeturno.app` (registered on Cloudflare) |
| Language | Student app: Spanish (Rioplatense) by default, English selectable in the Cuenta menu. Admin panel: Spanish (Rioplatense) only. Platform owner: English only |
| Public site | A signed-out visitor sees a public page at `/` (what DondeTurno is, free forever, the price of the logo) with pricing and the legal texts at their own URLs; see §3 and §10. Same Go binary, same SPA, no separate site |

---

## 2. System context

```mermaid
flowchart LR
  subgraph Users
    S[Student · phone PWA]
    A[Gym admin / teacher · desktop / phone]
    P[Platform owner]
  end
  subgraph Cloudflare
    EDGE[DNS + proxy + WAF + cache]
    R2[(R2: photos, backups)]
  end
  subgraph Server["App server"]
    APP[dondeturno.service\nGo binary: HTTPS :443\nAPI + SPA + jobs]
    BK[dondeturno-backup.timer\nnightly dump]
    DB[(MariaDB\nDB: dondeturno)]
  end
  SMS[SMS provider]

  S & A & P --> EDGE -->|"HTTPS, origin cert + mTLS"| APP
  APP --> DB
  APP --> SMS
  APP --> R2
  BK --> DB
  BK --> R2
```

- One app instance. Background jobs run in the same process.

---

## 3. URLs and tenancy

Single origin, gym chosen inside the app. One person can belong to several gyms (the "Tus escuelas" list), so one cookie and one origin keep switching instant.

| URL | What |
|---|---|
| `https://dondeturno.app/` | Signed in as a student: calendar of the current gym. Signed in as staff or platform owner: redirect to their panel. Signed out: the public page |
| `https://dondeturno.app/precios` | Pricing on its own page (the URL given to Paddle) |
| `https://dondeturno.app/escuela` | "Register / sign in to my school". School sign-in and registration are not built yet, so it shows an honest "opens soon" screen with the contact email |
| `https://dondeturno.app/terminos`, `/privacidad`, `/reembolsos` | Terms, Privacy and Refund policy in Spanish (the text that controls) |
| `https://dondeturno.app/en/terms`, `/en/privacy`, `/en/refunds` | The same three texts in English (a translation) |
| `https://dondeturno.app/g/{gymSlug}` | Student app for a specific gym (deep link) |
| `https://dondeturno.app/login` | Phone input screen (the student sign-in) |
| `https://dondeturno.app/l/{code}` | SMS or email short link → redeems the login token |
| `https://dondeturno.app/escuela` | School staff sign-in: Google or an email link (§5.3) |
| `https://dondeturno.app/escuela/nueva` | "Creá tu escuela": self-registration, needs a verified email |
| `https://dondeturno.app/admin/{gymSlug}/…` | Admin panel: Horarios, Actividades, Estudiantes, Equipo; `inicio` = "Primeros pasos" after registering |
| `https://dondeturno.app/platform/…` | Platform owner: gyms |
| `https://dondeturno.app/api/v1/…` | API |
| `https://dondeturno.app/api/v1/auth/oauth/google/callback` | Google sign-in callback (the redirect URI registered in Google Cloud) |
| `https://media.dondeturno.app/…` | Photos (R2 public bucket on a custom domain) |

Tenant isolation:
- Every gym-owned table has `gym_id`. Child tables reference parents by `(gym_id, id)`, so a row can never point into another gym.
- Every sqlc query for gym data takes `gym_id` as a parameter; handlers get it only from the authorized membership, never from the request body.
- Tests cover cross-tenant access for each admin endpoint.

---

## 4. Roles and permissions

| Role | Where it lives | Can |
|---|---|---|
| Platform owner | `users.is_platform_owner` | Create gyms, set the first admin by phone, suspend/resume gyms (also self-registered ones). UI in English |
| Gym admin | `memberships.role = 'admin'` | Everything in the gym: activity types, schedules, sessions, students, hold/unhold, staff (admins and teachers), resend links, rosters |
| Teacher | `memberships.role = 'teacher'` | Same admin panel as an admin, except: cannot hold/unhold students and cannot manage staff (otherwise a teacher could make themselves admin) |
| Student | `memberships.role = 'student'` | See the calendars of all the gym's schedules, book and cancel, change own photo, choose language |

- A person can be staff (admin or teacher) in one gym and student in another (or both in the same gym): one membership row per role.
- For teachers the hold controls are hidden in the UI and the hold endpoints return `403`.
- A suspended gym: admins and students get a "gym suspended" screen; data is kept.
- Schools can also register themselves (`/escuela/nueva`, `gyms.origin = 'self'`); the person who registers becomes the gym admin.

---

## 5. Authentication — SMS links, Google, email links

### 5.1 Flows

```mermaid
sequenceDiagram
  autonumber
  participant Ad as Admin
  participant App as App (Go)
  participant DB as MariaDB
  participant Q as SMS outbox worker
  participant Pv as SMS provider
  participant St as Student phone

  Ad->>App: POST students {name, phone, schedules}
  App->>DB: tx: upsert user by phone, create membership, create login token (purpose=invite), insert sms_outbox
  App-->>Ad: 201
  Q->>DB: pick pending sms (FOR UPDATE SKIP LOCKED)
  Q->>Pv: send "Náutico Ribera te dio de alta… dondeturno.app/l/K7Q2X9PM"
  St->>App: GET /l/K7Q2X9PM (SPA page)
  St->>App: POST /api/v1/auth/redeem {code}
  App->>DB: tx: check hash, not used, not expired → mark used, create auth_session
  App-->>St: Set-Cookie dt_session (HttpOnly, Secure, SameSite=Lax) → calendar
```

Returning user after logout:
1. `/login` → phone → `POST /api/v1/auth/request-link`.
2. Phone exists and has at least one active membership → new token (purpose `login`) + SMS → screen "Revisá tus SMS".
3. Phone unknown → `404 phone_not_found` → "No encontramos este teléfono…" (product decision: the error is explicit).

### 5.2 Rules

| Item | Value |
|---|---|
| Phones | Uruguay (+598), Argentina (+54) and Brazil (+55) only. Country from a dropdown: Uruguay by default on the login screen, the gym's country in admin forms. Parsed with `nyaruka/phonenumbers`, must be a valid mobile number of an allowed country, stored as E.164; Argentine numbers are normalized to the mobile form `+54 9 …` (local `0` and `15` dropped). Other countries → `400 phone_country_not_supported`. The allowed list is one Go constant mirrored in the SPA; both ship in the same binary |
| SMS language | Invite SMS in Spanish (sent by the gym). Login-link SMS in the user's saved language |
| Link code | 8 chars, Crockford base32, crypto-random (~40 bits); only its SHA-256 is stored |
| Lifetime | Invite: 7 days. Login: 15 minutes. Single use |
| Redeem | Only by `POST` from the page, never on `GET`, so SMS/messenger link previews do not burn the token |
| Session | Opaque 32-byte token in cookie `dt_session`; hash in `auth_sessions`; 180-day sliding expiry |
| Logout | Deletes the session row, clears the cookie, goes to `/login` |
| Rate limits | `request-link`: 3 per phone per hour, 10 per IP per hour (in app, keyed by `CF-Connecting-IP`) + Cloudflare WAF rule on the path. `redeem`: 10 per IP per 10 min |
| Resend | Admin "Reenviar link" creates a new invite token; older unused ones for that user from the same gym are revoked |
| CSRF | SameSite=Lax cookie + mutations require `Content-Type: application/json` + `Origin` check |

Students always sign in by SMS link. Staff added by phone and the platform owner sign in the same way; school staff with an email sign in with Google or an email link (§5.3).

### 5.3 School staff: Google or email link

`/escuela` (board `SchoolSignIn`) offers both; each ends in the same `dt_session` cookie as an SMS link.

| Item | Value |
|---|---|
| Google | OpenID Connect code flow with PKCE (S256), plain `net/http` behind the `auth.OAuthProvider` interface (more providers later). `GET /api/v1/auth/oauth/google/start` puts state, nonce and verifier into a signed, HttpOnly, 10-minute cookie `dt_oauth` (path `/api/v1/auth/oauth/`, key random per process) and redirects to Google; `…/callback` checks the cookie and state, exchanges the code, checks the ID token's issuer, audience, expiry and nonce, and accepts only `email_verified` accounts. The Google subject id is stored in `user_identities`. A new identity is linked (to the user with that email, or a new user) only when Google owns the mailbox: Gmail, or a Workspace account whose `hd` is the address's domain. Any other address may have changed hands since Google verified it, so it gets `/escuela?error=oauth_email` and signs in with the email link; identities linked earlier keep working. Success lands on `/escuela`, which sends the person on to the remembered page or their start page. Errors go back to `/escuela?error=oauth` or `?error=oauth_unverified`; 20 callbacks per IP per 10 min |
| Email link | `POST /api/v1/auth/email-link {email, turnstile_token}` creates the user if the address is new, makes a `login_tokens` row (purpose `email`, hash only, 15 minutes, single use) and queues a Spanish email (board `EmailSignIn`) in `email_outbox`. The link is the same `/l/{code}` page as SMS, with `?via=email`; redeeming it sets `email_verified_at`. Expired or used email links show `SchoolSignInExpired` (`details.channel = "email"`). Limits: 3 per address per hour, 10 per IP per hour, 10 emails per address per day |
| Email sending | `email_outbox` worker (like SMS; a sign-in email is not sent or retried after its link expires) → Resend HTTP API (`DT_RESEND_API_KEY`, `DT_EMAIL_FROM`). Without a key the link is written to the log in dev; in production email sign-in is off instead (links never reach the log) |
| Bot check | Cloudflare Turnstile on the email-link request and on registration, verified server-side (`DT_TURNSTILE_SITE_KEY`, `DT_TURNSTILE_SECRET`; skipped when unset in dev). Production never takes those requests unchecked: without Turnstile, registration and the email-link request are off (503 `signup_unavailable` / `email_signin_unavailable`). `GET /api/v1/auth/options` tells the SPA the site key, the configured providers, `email_link` and `school_signup` |
| Start page | A signed-in user with a verified email and no membership goes to `/escuela/nueva`; with a gym, to its admin panel |
| Phone users | Unchanged: a user may have a phone, an email or both; phone sign-in, invites and SMS links work as before |

Registration (`POST /api/v1/signup/schools`, board `SchoolRegister`): verified email required; country `UY` or `AR`, timezone one of the country's; slug checked live (`GET /api/v1/signup/slug`, reserved words refused, up to 3 free suggestions); acceptance of the current Terms (`/terminos`) and Privacy Policy (`/privacidad`) stored with version and time in `legal_acceptances`; Turnstile; at most 3 schools per user, 5 registrations per user and 10 per IP per hour. The new gym gets `origin = 'self'`, `created_by`, and an admin membership for the user, then the SPA opens "Primeros pasos" (`/admin/{slug}/inicio`). Invite SMS are capped at 100 per school per rolling day on top of 10 SMS per phone per day; a school's invites are counted and queued under a lock on its gym row, so concurrent invites cannot pass the cap. A new invite revokes only the same gym's older unused invites.

---

## 6. Domain model

### 6.1 Entities

```mermaid
erDiagram
  gyms ||--o{ memberships : has
  users ||--o{ memberships : has
  users ||--o{ auth_sessions : has
  users ||--o{ login_tokens : has
  users ||--o{ user_identities : has
  users ||--o{ legal_acceptances : accepts
  gyms ||--o{ activities : has
  gyms ||--o{ schedules : has
  schedules ||--o{ session_templates : has
  activities ||--o{ session_templates : uses
  schedules ||--o{ sessions : has
  session_templates ||--o{ sessions : generates
  activities ||--o{ sessions : uses
  sessions ||--o{ bookings : has
  memberships ||--o{ bookings : makes
```

### 6.2 Tables (main columns)

Conventions: InnoDB, `utf8mb4` / `utf8mb4_unicode_520_ci` (accent-insensitive search: "Gomez" finds "Gómez"); ids `BIGINT UNSIGNED AUTO_INCREMENT`; times `DATETIME(3)` in UTC (the connection sets `time_zone = '+00:00'`, the driver uses `parseTime=true&loc=UTC`); enums as `ENUM`.

| Table | Columns |
|---|---|
| `gyms` | `id`, `slug` (unique), `name`, `country` (`UY`/`AR`/`BR`), `timezone` (IANA, e.g. `America/Montevideo`), `color`, `logo_key`, `status` (`active`/`suspended`), `origin` (`platform`/`self`), `created_by` (user, NULL for older gyms), `created_at` |
| `users` | `id`, `phone_e164` (unique, NULL for email-only school staff), `email` (unique, NULL), `email_verified_at`, `photo_key`, `locale` (`es`/`en`, default `es`), `is_platform_owner`, `created_at`, `last_login_at` |
| `user_identities` | `id`, `user_id`, `provider` (`google`), `provider_user_id` (unique per provider), `email`, `name`, `created_at`, `last_login_at` |
| `legal_acceptances` | `id`, `user_id`, `gym_id`, `terms_version`, `privacy_version`, `accepted_at` |
| `memberships` | `id`, `gym_id`, `user_id`, `role` (`student`/`teacher`/`admin`), `full_name` (as the gym entered it), `status` (`active`/`hold`), `hold_since`, `invited_at`, `first_login_at`; unique `(gym_id, user_id, role)` |
| `activities` | `id`, `gym_id`, `name`, `color`, `default_duration_min`, `default_capacity`, `active` |
| `schedules` | `id`, `gym_id`, `name` ("Adultos · Verano"), `valid_from`, `valid_to` — visible to every student of the gym as soon as it has classes |
| `session_templates` | `id`, `gym_id`, `schedule_id`, `activity_id`, `weekday`, `start_local` (TIME), `duration_min`, `capacity`, `valid_from`, `valid_to` — weekly repeat |
| `sessions` | `id`, `gym_id`, `schedule_id`, `activity_id`, `template_id` (NULL = one-time), `starts_at`, `ends_at`, `capacity`, `status` (`scheduled`/`cancelled`), `cancel_reason`; index `(gym_id, schedule_id, starts_at)` |
| `bookings` | `id`, `gym_id`, `session_id`, `membership_id`, `user_id`, `starts_at`, `ends_at` (copy of the session time), `status` (`booked`/`cancelled`), `active_key` (generated, see §7), `created_at`, `cancelled_at`, `cancelled_by`; index `(user_id, status, starts_at)` |
| `login_tokens` | `id`, `user_id`, `gym_id` (for the invite text), `code_hash` (unique), `purpose` (`invite`/`login`/`email`), `expires_at`, `used_at`, `revoked_at` |
| `auth_sessions` | `id`, `user_id`, `token_hash` (unique), `created_at`, `last_seen_at`, `expires_at`, `user_agent` |
| `sms_outbox` | `id`, `gym_id` (invites: the sending gym, for the daily cap), `phone_e164`, `body`, `status` (`pending`/`sent`/`failed`), `attempts`, `next_attempt_at`, `provider_msg_id`, `error`, `created_at` |
| `email_outbox` | `id`, `to_email`, `subject`, `text_body`, `html_body`, `status` (`pending`/`sent`/`failed`), `attempts`, `next_attempt_at`, `expires_at` (sign-in links: never sent or retried after it), `provider_msg_id`, `error`, `created_at`, `sent_at` |
| `audit_log` | `id`, `gym_id`, `actor_user_id`, `action`, `entity`, `entity_id`, `data` (JSON), `at` |
| `gym_subscriptions` | `id`, `gym_id`, `paddle_subscription_id` (unique), `paddle_customer_id`, `status` (Paddle's: `active`/`trialing`/`past_due`/`paused`/`canceled`), `current_period_end`, `cancel_at_period_end`, `ended_at`, `paddle_updated_at` (newest Paddle change applied), `created_at`, `updated_at` |
| `paddle_events` | `event_id` (primary key: each webhook is applied once), `event_type`, `occurred_at`, `received_at` |

The name lives on the membership, so each gym keeps its own record of the person; the photo lives on the user and is the same everywhere.

### 6.3 Recurring sessions

- "Cada semana" (default) creates a `session_template`; "Una sola vez" creates a single `sessions` row with `template_id = NULL`.
- Templates are expanded into concrete `sessions` rows for a rolling window of **8 weeks**, inside the schedule's `valid_from…valid_to`. A daily job extends the window; any template change re-expands right away.
- Local time + gym timezone → UTC `starts_at` computed in Go at expansion time (no MariaDB time-zone tables needed), so DST in other countries is handled.
- "Cancelar solo la clase del …" sets that one `sessions.status = 'cancelled'`; its bookings are cancelled in the same transaction.
- Editing a template changes future occurrences that have not started; existing bookings move with them.
- Deleting a template or activity with future bookings asks for confirmation and cancels those bookings.

---

## 7. Booking rules

MariaDB has no exclusion constraints or partial indexes, so the rules are enforced with row locks inside one transaction in `POST /gyms/{slug}/sessions/{id}/booking`:

```sql
START TRANSACTION;
SELECT id FROM users WHERE id = ? FOR UPDATE;                 -- one booking at a time per person (all gyms)
SELECT capacity, starts_at, ends_at, status FROM sessions
  WHERE id = ? AND gym_id = ? FOR UPDATE;                      -- one booking at a time per session
SELECT COUNT(*) FROM bookings WHERE session_id = ? AND status = 'booked';
SELECT s.name FROM bookings b JOIN sessions … WHERE b.user_id = ? AND b.status = 'booked'
  AND b.starts_at < :ends_at AND b.ends_at > :starts_at LIMIT 1;
INSERT INTO bookings (…);
COMMIT;
```

| Rule | How |
|---|---|
| Session open | `status = 'scheduled'` and `starts_at > now` |
| Student allowed | Active membership in the gym (not `hold`), gym not suspended (every schedule of the gym is open to its students) |
| Capacity ("Agotado") | Session row locked, booked count < `capacity` |
| No overlapping classes | User row locked, no other `booked` row of the same user that overlaps in time. Per person, so it also covers classes in two different gyms |
| No double booking (DB backstop) | `active_key TINYINT AS (IF(status = 'booked', 1, NULL)) STORED` + `UNIQUE (session_id, membership_id, active_key)`; cancelled rows have NULL and never collide |
| Cancel | Allowed until the class starts |
| Hold | Future bookings are kept; the hold dialog shows how many and can cancel them in the same step. Admin only |
| Lowering capacity | Rejected when a session already has more bookings than the new capacity: `409 capacity_below_bookings` with the sessions listed |

The calendar endpoint returns, per session: spots left, `booked_by_me`, and `conflict_with` (name of my overlapping class), so the UI shows Anotarme / Reservado / Agotado / gray Anotarme without its own logic. The server re-checks everything on booking.

When a template change moves a session, the bookings' `starts_at/ends_at` are updated in the same transaction after the same overlap check per affected user; if any would overlap, the change is rejected with the list of affected students.

---

## 8. API (v1)

All JSON. Errors: `{ "error": { "code": "phone_not_found", "message": "…" } }`.

| Group | Endpoints |
|---|---|
| Auth | `POST /auth/request-link` · `POST /auth/redeem` · `POST /auth/logout` · `GET /auth/options` · `POST /auth/email-link` · `GET /me` (user, memberships, gyms) · `PATCH /me` (`locale`) · `PUT /me/photo` · `DELETE /me/photo` |
| OAuth | `GET /auth/oauth/{provider}/start` · `GET /auth/oauth/{provider}/callback` — browser redirects, outside the OpenAPI contract |
| Signup | `GET /signup/slug?slug=&name=&country=` · `POST /signup/schools` |
| Student | `GET /gyms/{slug}/calendar?from=&to=` · `POST /gyms/{slug}/sessions/{id}/booking` · `DELETE /gyms/{slug}/sessions/{id}/booking` · `GET /gyms/{slug}/my-bookings?upcoming=true` |
| Admin · activities | `GET/POST /admin/{slug}/activities` · `PATCH/DELETE /admin/{slug}/activities/{id}` |
| Admin · schedules | `GET/POST /admin/{slug}/schedules` · `PATCH/DELETE …/{id}` · `GET …/{id}/week?start=` |
| Admin · sessions | `POST /admin/{slug}/templates` · `PATCH/DELETE …/templates/{id}` · `POST /admin/{slug}/sessions` (one-time) · `PATCH …/sessions/{id}` · `POST …/sessions/{id}/cancel` · `GET …/sessions/{id}/roster` |
| Admin · students | `GET /admin/{slug}/students?q=&status=` · `POST …/students` (sends SMS) · `PATCH …/students/{id}` · `POST …/students/{id}/hold` · `POST …/students/{id}/unhold` · `POST …/students/{id}/resend-link` |
| Admin · staff | `GET/POST /admin/{slug}/staff` (`name`, `phone`, `role`: `admin`/`teacher`; sends SMS) · `PATCH/DELETE …/staff/{id}` |
| Admin · school | `GET/PATCH /admin/{slug}/school` (data, logo state, checkout data) · `PUT/DELETE /admin/{slug}/logo` (multipart, only while paid) · `POST …/logo/portal` (Paddle customer portal link) · `POST …/logo/cancel` (no renewal) |
| Billing | `GET /billing/config` (public: Paddle environment, client token, price) |
| Platform | `GET/POST /platform/gyms` · `PATCH /platform/gyms/{id}` · `POST /platform/gyms/{id}/suspend` · `POST …/resume` |

Authorization middleware: resolve session → user; for `/gyms/{slug}` and `/admin/{slug}` load the membership for `(user, gym)` with the needed role, put `gym_id` and `membership_id` in the request context. `/admin/{slug}` accepts `admin` or `teacher`; hold, unhold, staff, school and logo endpoints require `admin`. `/platform` requires `is_platform_owner`.

Paddle's webhook is `POST /webhooks/paddle`, outside `/api/v1`: no session, no CSRF check; its signature is the authentication (§17).

Health endpoints live on a second, plain-HTTP listener bound to `127.0.0.1:8081` only: `GET /healthz` (process up), `GET /readyz` (DB reachable, migrations done).

---

## 9. Backend structure

```
cmd/dondeturno/main.go        config, wiring, servers, jobs; subcommands: serve (default), migrate, backup
internal/
  api/                        generated OpenAPI server + handlers (thin)
  auth/                       links, sessions, middleware, rate limits, Google OAuth, email links, Turnstile
  booking/                    calendar, book/cancel rules
  schedule/                   activities, schedules, templates, expansion
  people/                     students, admins, hold
  platform/                   gyms
  signup/                     school self-registration, slug check and suggestions
  sms/                        Sender interface, Twilio, dev console sender, outbox worker
  email/                      Sender interface, Resend, dev console sender, outbox
  media/                      photo validation, R2 client (S3 API)
  backup/                     mariadb-dump → gzip → local + R2
  jobs/                       runner guarded by MariaDB GET_LOCK()
  store/                      sqlc output
  web/                        embed.FS of the built SPA, SPA fallback
db/migrations/                goose SQL files
db/queries/                   sqlc SQL files
api/openapi.yaml              API contract
web/                          React app
scripts/deploy.sh             build + copy + restart
deploy/                       systemd units, run.sh template, Cloudflare notes
```

- Handlers stay thin; rules live in the domain packages, which take a `*sql.Tx` so tests run against a real MariaDB.
- Config only from environment variables (set in `run.sh`).
- Logs: `log/slog` JSON to stdout → journald.
- Migrations run on start under `GET_LOCK('dondeturno_migrate')`; `dondeturno migrate` runs them by hand.

### Background jobs (in-process)

| Job | When |
|---|---|
| SMS outbox sender | Every few seconds; `FOR UPDATE SKIP LOCKED`; retries with backoff up to 5 times |
| Email outbox sender | Same as SMS, through Resend |
| Session expansion | Daily at 03:00 gym time + after any template change |
| Cleanup | Daily: expired tokens and sessions, old outbox rows, users made by an email-link request that was never opened |

---

## 10. Frontend structure

| Item | Choice |
|---|---|
| App | One Vite SPA, four route trees: public site (`/`, `/precios`, `/escuela`, legal texts), student (`/` when signed in, `/g/$slug`), admin `/admin/$slug`, platform `/platform` |
| Code splitting | Admin and platform are lazy chunks; students download only the student part. The public page and the legal texts are lazy chunks too, so a signed-in student never downloads them |
| Data | TanStack Query; booking and cancel update the cache optimistically and roll back on error |
| Styles | Tailwind with the design's CSS variables (`--bg`, `--ac`, `--glass`…); light/dark from the system setting |
| PWA | `vite-plugin-pwa`: manifest, home-screen icon, offline app shell (data still needs network) |
| i18n | Student app: `es` (Rioplatense, default) and `en`; switch "Idioma / Language" in the Cuenta menu, saved with `PATCH /me` and in `localStorage`, so the login screen keeps the language after logout. Admin panel: Spanish only. Platform: English only. Public page and `/escuela`: Spanish only (`site.es.ts`). Legal texts: Spanish and English, one URL per language (`legal.es.ts`, `legal.en.ts` for the layout texts, `src/site/legal/*` for the documents). Messages in `web/src/i18n/student.es.ts`, `student.en.ts`, `admin.es.ts`, `platform.en.ts` through `t()`; API errors are codes, the SPA turns them into text. Dates and times through `Intl` (`es-UY` / `en`) in the gym's timezone |
| Phone input | Country dropdown 🇺🇾 +598 (default) / 🇦🇷 +54 / 🇧🇷 +55 next to the number field, on login and in admin/platform forms |
| Photos | Resized in the browser to 512×512 JPEG before upload |
| API types | Generated from `api/openapi.yaml` |

### Public site (`web/src/site`)

- `/` is one route for everybody. Its `beforeLoad` (`redirectHomeToPanel`) loads `/me`: staff and the platform owner go to their panel; students and signed-out visitors stay. The page then shows the student calendar when `/me` returned a user and the public page when it did not. Only a network error stops the page (offline PWA retry screen); any other failure of `/me` still shows the public page.
- The public page follows `design/Public.dc.html` and `PublicMobile.dc.html` (one responsive component); `/precios` is its pricing section on a page of its own.
- Every number in the public page and the legal texts comes from `web/src/site/config.ts` (price, SMS cap, notice periods, update date, seller line, contact email), so a change is made once.
- A legal text is a typed object (`summary` + `sections` with ids), one per document and language, rendered by `LegalPage` in the layout of `design/Legal.dc.html`. Inline markup: `[label](url)`, `**bold**`, `` `code` ``. A test requires Spanish and English to have the same sections, in the same order, with the same paragraphs and lists, and every internal link to be a legal URL of the same language.
- Spanish controls. The English page shows a translation notice that links to the Spanish page.
- The sign-in screens (`/login`, "Revisá tus SMS", `/escuela`) show "Términos · Privacidad" in the screen's language (`src/app/LegalLinks.tsx`).
- `web/index.html` carries a `<noscript>` summary with links to the pricing and legal pages, for crawlers and reviewers that do not run JavaScript. The pages themselves are rendered by the SPA (no server-side rendering).

### Brand assets

App icon: a ticket with a stopwatch in the app's teal (#16A79E → #075A55 background, #0A6E69 stopwatch). Sources in `brand/` (`icon.svg`, `icon-square.svg` full-bleed, `icon-maskable.svg` with the safe zone, `og-image.svg`); ready files in `web/public/`, served from the site root:

| File | Use |
|---|---|
| `favicon.svg`, `favicon.ico` (32 px) | Browser tab |
| `apple-touch-icon.png` (180 px, square; iOS rounds it) | iPhone home screen |
| `icon-192.png`, `icon-512.png` | PWA manifest, `purpose: any` |
| `icon-maskable-512.png` | PWA manifest, `purpose: maskable` (Android) |
| `og-image.png` (1200×630) | Link preview in SMS, WhatsApp, iMessage for `/l/{code}` and `/` |

`index.html` head:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:title" content="DondeTurno">
<meta property="og:image" content="https://dondeturno.app/og-image.png">
```

The manifest (from `vite-plugin-pwa`): `name` and `short_name` "DondeTurno", `lang` "es", `display` "standalone", `start_url` "/", `background_color` and `theme_color` "#F5F7F9", icons as in the table.

---

## 11. Files (photos)

- Upload: `PUT /me/photo` (multipart, ≤ 1 MB). The server decodes the image, re-encodes it as JPEG (drops metadata), stores it in R2 under a random key, saves the key on `users.photo_key`, deletes the old file.
- School logo: `PUT /admin/{slug}/logo`, same checks and processing, key on `gyms.logo_key`. Allowed only while the logo is paid. The key stays when the payment lapses, so the logo comes back on renewal; the API sends `logo_url` only while it is paid.
- Served from `https://media.dondeturno.app/{key}` with long cache headers. Nothing is stored on the server disk.

---

## 12. Server

A small Linux VM with systemd, a host firewall and a local MariaDB, in a region close to Montevideo and Buenos Aires; Cloudflare serves static files from nearby edges.

DondeTurno footprint: the Go process uses 30–80 MB of RAM; the database grows by about 50 KB per active student per year; photos are in R2, not on the server disk.

Scaling is vertical: upgrade the server plan (CPU, RAM) when needed, then raise `innodb_buffer_pool_size` to use the new RAM. Signals to upgrade: available RAM under 150 MB, load average above the vCPU count for long periods, or slow API responses.

---

## 13. Deployment

- It runs as its own system user `dondeturno` with only the right to bind port 443, not as root.
- Its files live in `/srv/dondeturno`.

### 13.1 Files on the server

```
/srv/dondeturno/
  dondeturno                 binary
  run.sh                     settings and secrets, mode 700, owner dondeturno
  tls/origin.pem             Cloudflare Origin certificate
  tls/origin-key.pem         its key, mode 600
  tls/cf-origin-pull-ca.pem  Cloudflare Authenticated Origin Pulls CA
  backups/                   last 7 nightly dumps
```

`run.sh`:

```sh
#!/bin/sh
DT_ENV=production \
DT_PUBLIC_URL=https://dondeturno.app \
DT_LISTEN=:443 \
DT_HEALTH_LISTEN=127.0.0.1:8081 \
DT_TLS_CERT=/srv/dondeturno/tls/origin.pem \
DT_TLS_KEY=/srv/dondeturno/tls/origin-key.pem \
DT_TLS_CLIENT_CA=/srv/dondeturno/tls/cf-origin-pull-ca.pem \
DT_DB_DSN='dondeturno:<password>@unix(/run/mysqld/mysqld.sock)/dondeturno?parseTime=true&loc=UTC&charset=utf8mb4&collation=utf8mb4_unicode_520_ci' \
DT_SMS_PROVIDER=twilio \
DT_TWILIO_ACCOUNT_SID=… \
DT_TWILIO_AUTH_TOKEN=… \
DT_TWILIO_FROM=… \
DT_R2_ACCOUNT_ID=… \
DT_R2_ACCESS_KEY_ID=… \
DT_R2_SECRET_ACCESS_KEY=… \
DT_R2_MEDIA_BUCKET=dondeturno-media \
DT_R2_BACKUP_BUCKET=dondeturno-backups \
DT_MEDIA_URL=https://media.dondeturno.app \
DT_GOOGLE_CLIENT_ID=… \
DT_GOOGLE_CLIENT_SECRET=… \
DT_RESEND_API_KEY=… \
DT_EMAIL_FROM='DondeTurno <no-responder@dondeturno.app>' \
DT_TURNSTILE_SITE_KEY=… \
DT_TURNSTILE_SECRET=… \
DT_PADDLE_ENV=production \
DT_PADDLE_CLIENT_TOKEN=live_… \
DT_PADDLE_PRICE_ID=pri_… \
DT_PADDLE_API_KEY=pdl_live_apikey_… \
DT_PADDLE_WEBHOOK_SECRET=pdl_ntfset_… \
exec /srv/dondeturno/dondeturno "$@"
```

School sign-in settings are optional; production starts without them and keeps the matching school feature off rather than unprotected, logging one startup warning per unset key (`optional setting missing: feature off`):

| Setting | Unset in production | Unset in development |
|---|---|---|
| `DT_GOOGLE_CLIENT_ID` / `DT_GOOGLE_CLIENT_SECRET` (Google OAuth web client) | No Google button | No Google button |
| `DT_RESEND_API_KEY` (with `DT_EMAIL_FROM`, a sender on a domain verified in Resend) | School email sign-in off: `/escuela` hides the email form, `POST /auth/email-link` answers 503 `email_signin_unavailable`, nothing is logged | Links written to the log |
| `DT_TURNSTILE_SITE_KEY` / `DT_TURNSTILE_SECRET` | Registration and the email-link request off: `/escuela` and `/escuela/nueva` say registration is not open yet, the endpoints answer 503 | No bot check |

Each pair must be set together. Students' SMS links and current admins' phone sign-in never depend on these settings.

### 13.2 systemd units

`/etc/systemd/system/dondeturno.service`:

```ini
[Unit]
Description=dondeturno
After=network.target mariadb.service

[Service]
Type=simple
User=dondeturno
ExecStart=/srv/dondeturno/run.sh serve
Restart=always
RestartSec=5
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/dondeturno
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/dondeturno-backup.service` (`Type=oneshot`, same `User=`, `ExecStart=/srv/dondeturno/run.sh backup`) and `dondeturno-backup.timer` (`OnCalendar=*-*-* 06:30:00 UTC`, `Persistent=true`). The backup runs `mariadb-dump --single-transaction`, gzips to `backups/`, keeps 7 locally and uploads to R2 (R2 lifecycle keeps 30 days).

### 13.3 First-time setup (once)

1. Cloudflare (the domain is already registered there): DNS `A dondeturno.app` → server IP, **proxied**; SSL/TLS mode **Full (strict)**; create an **Origin Certificate** for `dondeturno.app`, `*.dondeturno.app`; turn on **Authenticated Origin Pulls**; R2 buckets `dondeturno-media` (custom domain `media.dondeturno.app`) and `dondeturno-backups`; WAF rate-limit rule on `POST /api/v1/auth/request-link`; cache rule: `/assets/*` cache 1 year, `/api/*` bypass.
2. Server:

```bash
ssh <host> 'useradd --system --home /srv/dondeturno --shell /usr/sbin/nologin dondeturno && mkdir -p /srv/dondeturno/tls /srv/dondeturno/backups && chown -R dondeturno: /srv/dondeturno && chmod 700 /srv/dondeturno'
```

```bash
ssh <host> "mariadb -e \"CREATE DATABASE dondeturno CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci; CREATE USER 'dondeturno'@'localhost' IDENTIFIED BY '<password>'; GRANT ALL ON dondeturno.* TO 'dondeturno'@'localhost';\""
```

```bash
ssh <host> 'ufw allow 443/tcp'
```

3. Copy the TLS files and `run.sh` (mode 600/700, owner `dondeturno`), install the three units, then:

```bash
ssh <host> 'systemctl daemon-reload && systemctl enable --now dondeturno dondeturno-backup.timer'
```

Port 443 is open to everyone, but the app only completes TLS for clients presenting Cloudflare's origin-pull certificate, so direct hits to the IP are refused.

### 13.4 Every deploy — `scripts/deploy.sh`

```bash
npm --prefix web ci && npm --prefix web run build          # → internal/web/dist
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o dondeturno ./cmd/dondeturno
scp dondeturno <host>:/srv/dondeturno/dondeturno.new
ssh <host> 'cd /srv/dondeturno && chown dondeturno: dondeturno.new && mv dondeturno.new dondeturno && systemctl restart dondeturno && sleep 2 && curl -sf 127.0.0.1:8081/readyz'
```

Rollback: keep the previous binary as `dondeturno.prev`; `mv` it back and restart.

Logs:

```bash
ssh <host> journalctl -u dondeturno -n 50 --no-pager
```

### 13.5 Environments

| Env | How |
|---|---|
| Local | `go run ./cmd/dondeturno` + `npm --prefix web run dev` (proxy to the API). Database: `dondeturno_dev` on the server through `ssh -N -L 3307:127.0.0.1:3306 <host>` (no local MariaDB needed; installing one on the Mac only if you approve). SMS sender `console` prints links to the log |
| Tests | Same tunnel, database `dondeturno_test`, wiped per run |
| Production | As above |

---

## 14. Security and privacy

- Personal data: phone numbers, names, and the email of school staff who sign in by email or Google. Phones are shown in full only to admins of the gym that has the person.
- Session and link tokens are stored only as hashes.
- The app runs as a non-root user with systemd sandboxing; its MariaDB user has rights only on `dondeturno.*` and connects over the local socket.
- Origin reachable only through Cloudflare (Authenticated Origin Pulls); real client IP from `CF-Connecting-IP`.
- Security headers: strict CSP (self + `media.dondeturno.app`; `challenges.cloudflare.com` for scripts and frames only when Turnstile is on; Paddle's checkout, `cdn.paddle.com` scripts and `*.paddle.com` frames and requests, only when `DT_PADDLE_CLIENT_TOKEN` is set), HSTS, `X-Content-Type-Options`, `Referrer-Policy: same-origin`.
- Audit log for hold/unhold, student create/edit, session cancel, gym suspend, school self-registration, logo subscription changes.
- Card data never reaches DondeTurno: Paddle's checkout runs in Paddle's frame. The server stores only Paddle ids and the subscription state.

---

## 15. Observability

- Logs: JSON to journald (`journalctl -u dondeturno`).
- Health: `/readyz` on the local listener, used by the deploy script; external uptime check on the public `/` page.
- Alerts: none in v1. Failed SMS after retries, job failures, backup failures and 5xx responses are logged at error level (`scripts/logs.sh`).

---

## 16. Product decisions

Decided 2026-12-08.

| Topic | Decision |
|---|---|
| Hold → future bookings | Kept; the admin sees the count and can cancel them in the same dialog |
| Cancellation cutoff | None: students can cancel until the class starts |
| Capacity below current bookings | Not allowed |
| SMS provider and cost | Twilio, cost on the platform; the owner registers the account |
| Domain | `dondeturno.app` |
| Reminders (e.g. SMS the day before) | Not in v1 |
| Markets | Uruguay first, Argentina later; phones from Uruguay, Argentina and Brazil at launch |

### Public launch (decided 2026-12-10)

| Topic | Decision |
|---|---|
| Free forever | All core functionality (schedules, bookings, students, team) is free forever, and the Terms say so. The Terms keep the right to shut the service down (with notice and a data export) and to cap SMS (today 10 per phone number in any 24 hours, `internal/sms/outbox.go`) |
| Paid feature | Only one: showing the school's own logo. USD 79 per year before tax, with tax added on top in every country; written "USD 79 / año + IVA" in Spanish and "USD 79 / year + VAT" in English (`LOGO_PRICE_LABEL` in `web/src/site/config.ts`). Unlimited students, the same list price in Uruguay and Argentina. Auto-renewing yearly subscription. Purely cosmetic: no extra support, no SLA. When payment lapses the logo is hidden and the image is kept |
| Payments | Paddle is the merchant of record: it sells, invoices, collects tax and handles refunds. The price excludes tax: Paddle adds the tax due in the buyer's country at checkout and shows the final amount before payment (22% IVA for Uruguay consumers; Paddle decides the rest). The Terms, the Refund policy and the public page say so |
| Refunds | 14 days from the payment date (the first payment and each yearly renewal), requested through Paddle. "No refunds" is not allowed by Paddle: a seller refund policy must be 14 to 90 days (<https://developer.paddle.com/embedded-billing-partner-skills/.well-known/skills/draft-seller-policies/SKILL.md>). The window is `REFUND_DAYS` in `web/src/site/config.ts`; the Terms, the Refund policy and the public page read it. When a charge is refunded the logo is hidden and the image is kept |
| Data roles | The school is the *responsable* and DondeTurno the *encargado* for student data (Ley 18.331). Sub-processors: Twilio (SMS), Cloudflare (hosting, R2), Paddle (payments); Google sign-in and an email sender will be added with school registration |
| Liability | "As is", no warranty, no SLA, no support obligation; liability capped at the fees paid in the last 12 months (zero for free schools), to the maximum extent Uruguayan law allows. Wilful misconduct, gross negligence, consumer rights (Ley 17.250) and data-protection duties (Ley 18.331) are not excluded |
| Law and language | Uruguayan law, courts of Montevideo. Spanish text controls; English is a translation. Launch countries: Uruguay and Argentina only |
| Seller | A sole trader (Uruguayan *unipersonal*) under the brand krekov.ai, printed in the Terms as "Oleg Krekov (krekov.ai)". Public contact email: `hola@dondeturno.app` (Cloudflare Email Routing forwards it). A lawyer reviews the legal text later |
| School registration | Not built. `/escuela` is where "Registrar mi escuela" and "Entrar a mi escuela" lead and shows "opens soon" until the registration and school sign-in screens exist; replace that route's component then |

---

## 17. Payments — the school logo (Paddle)

The only paid feature: a school can show its logo instead of the initials tile. USD 79 per year before tax, the same
price in every country, renewed every year; IVA is added on top ("USD 79 / año + IVA"): the Paddle price's tax mode is
exclusive, so Paddle adds the tax at checkout. Paddle Billing is the merchant of record (it sells, charges, invoices
and handles taxes and refunds); DondeTurno never sees card data. Refund policy: refund within 14 days of each payment,
issued in Paddle.

**Rule.** The logo shows while the gym has a subscription that is `active`, `trialing` or `past_due` (Paddle is
retrying the charge), or `canceled` with `current_period_end` still in the future. Otherwise the initials show. The
image (`gyms.logo_key`) is kept, so it shows again after a renewal. `logo_url` in the API follows this rule;
`PlatformGym.logo` shows the state to the platform owner.

**Checkout.** The admin "Escuela" page loads Paddle.js v2 from `https://cdn.paddle.com/paddle/v2/paddle.js` only when
needed and opens the overlay checkout for `DT_PADDLE_PRICE_ID`, quantity 1. `customData` carries `gym_id`, `user_id`
and `dt_sig`, an HMAC of both made with a key derived from `DT_PADDLE_WEBHOOK_SECRET`, so a browser cannot attach a
payment to another gym. The page never trusts the checkout's own events or success screen: after `checkout.completed`
it only polls `GET /admin/{slug}/school` until the webhook has turned the logo on.

**Payment link.** Paddle's default payment link is `https://dondeturno.app/pago`. Paddle sends links like
`/pago?_ptxn=txn_…` (for example to update a card); that page initializes Paddle.js, which opens the transaction's
checkout by itself. No sign-in is needed there.

**Webhook.** `POST /webhooks/paddle`:
1. Verifies `Paddle-Signature` (`ts=…;h1=…`): HMAC-SHA256 of `ts:` + raw body with `DT_PADDLE_WEBHOOK_SECRET`,
   constant-time compare, any `h1` may match (secret rotation), timestamp at most 5 minutes off. Bad → 401.
2. Applies each `event_id` once (`paddle_events`), in the same transaction as the change.
3. `subscription.created/activated/updated/past_due/paused/resumed/canceled` carry the subscription; for
   `transaction.completed` and `adjustment.*` (refunds, chargebacks) the server fetches the subscription from the API.
   The new state is always Paddle's subscription status; a refund changes the logo only if Paddle cancels the
   subscription.
4. The gym comes from the stored row (by `paddle_subscription_id`) or, the first time, from the signed `customData`.
   Older payloads never overwrite newer ones (`paddle_updated_at`). Events for unknown gyms are logged and acknowledged.
   The `customData` signature uses the webhook secret. A checkout signed with the old secret can no longer be linked
   to its gym, and its first subscription webhook may come after the checkout has closed. So before rotating the
   secret, turn checkout off (unset `DT_PADDLE_CLIENT_TOKEN` and `DT_PADDLE_PRICE_ID`), wait until every completed
   purchase shows its logo (Paddle has delivered the subscription events), then rotate and turn checkout back on. The
   Escuela page reloads its checkout data when "Pagar" is clicked, so only a checkout already on screen, or one reopened
   later from a Paddle checkout-recovery email, keeps the old signature. Such a purchase is logged as
   `paddle webhook: subscription without a known gym` with its subscription id; link it to its school by hand.
5. Answers 200 once stored; 5xx makes Paddle retry.

**Manage and cancel.** "Administrar pago" asks the server for a customer portal link
(`POST /customers/{id}/portal-sessions`), where the customer changes the card and downloads invoices. "Cancelar
renovación" calls `POST /subscriptions/{id}/cancel` with `effective_from: next_billing_period`: the logo stays until
the paid year ends ("visible hasta …").

**Paddle settings.** One notification destination (`https://dondeturno.app/webhooks/paddle`) with the events above; an
API key with `subscription.read`, `subscription.write` and `customer_portal_session.write`; a client-side token; the
product "DondeTurno — Logo de la escuela" with one yearly USD 79 price (tax mode exclusive); the default payment link above. The sandbox
uses the same setup with `DT_PADDLE_ENV=sandbox` (sandbox catalog: product `pro_01m9h75f9gpjp44ndbvxrkq76h`, price
`pri_01m9h78mjt5r6kfers8ptxme2t`). Cloudflare must not challenge `POST /webhooks/paddle`.

**Config.** `DT_PADDLE_ENV` (sandbox|production, default sandbox), `DT_PADDLE_CLIENT_TOKEN` (`test_…` in the sandbox),
`DT_PADDLE_PRICE_ID`, `DT_PADDLE_API_KEY`, `DT_PADDLE_WEBHOOK_SECRET`; `DT_PADDLE_API_BASE` overrides the API URL in
tests. Checkout needs the client token, the price and the webhook secret together (the server refuses to start with a
token but no secret); without them the page shows that payment is not available. Without an API key, events that
need a subscription lookup are not acknowledged, so Paddle retries them once the key is set. The time zone of a school
cannot change from the Escuela page while classes are scheduled ahead (`timezone_has_classes`).

**Rollback after live purchases.** A binary from before this feature does not process Paddle's notifications and
shows any stored logo whether paid or not, while Paddle keeps renewing. So once a logo has been sold: never run the
`00005` down migration (it drops the subscription rows and the event log; nothing is canceled at Paddle). Prefer rolling
forward with a fix. If an older binary must run: it does not answer `POST /webhooks/paddle` with 200, so Paddle
records those deliveries as failed and retries them; replay any still failed from Paddle's notification log once the
new binary is back. Before starting it, copy `id, logo_key` of every gym with a logo to a backup table, then clear
`gyms.logo_key` for schools whose logo is not paid. While it runs, check Paddle daily for subscriptions that ended
or went unpaid and clear those schools' keys too. Once the new binary is back and the notifications are replayed,
restore each saved key where `logo_key` is still empty (an admin who uploaded a new logo meanwhile keeps it); the
paid rule then decides again what shows. Renewals and cancellations stay managed in Paddle meanwhile.
