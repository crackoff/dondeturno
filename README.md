<p align="center">
  <img src="docs/images/banner.png" alt="DondeTurno — class sign-up for gyms and sports schools" width="720">
</p>

<p align="center">
  <a href="https://github.com/crackoff/dondeturno/actions/workflows/ci.yml"><img src="https://github.com/crackoff/dondeturno/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-0A6E69" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/Go-1.27-00ADD8?logo=go&logoColor=white" alt="Go 1.27">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/MariaDB-10.11-003545?logo=mariadb&logoColor=white" alt="MariaDB 10.11">
</p>

**DondeTurno** lets gyms, studios and sports schools publish their weekly classes and lets students reserve a spot from their phone. No passwords, no emails, no app store: students open a link from an SMS and book.

> 🇺🇾 *Reservá tu clase desde el celular.* Built for Uruguay first, with phone numbers from Uruguay, Argentina and Brazil.

**Status:** under active development, not launched yet.

## Features

**Students** (mobile PWA, Spanish or English)
- Week calendar of the classes they have access to, with spots left
- One-tap booking and cancelling until the class starts
- Guarded against overbooking and overlapping classes, even across two gyms
- Profile photo, language switch, several gyms on one phone number

**Gym admins and teachers** (desktop and mobile, Spanish)
- Activities with color, default duration and capacity
- Schedules with weekly templates or one-off classes; edit, cancel or move a single class
- Students: add by phone, give access to schedules, resend the sign-in link, put on hold
- Rosters per class; staff management (admins only)

**Platform owner**
- Create gyms with their first admin, suspend and resume them

**Under the hood**
- Multi-tenant: one database, every gym-owned row keyed by gym
- Phone-only sign-in with single-use SMS links (Twilio, through a database outbox)
- Booking rules enforced in one transaction with row locks
- Light and dark themes, installable as an app

## Tech stack

| Layer | Choice |
|---|---|
| Backend | Go, one static binary with the web app embedded; `net/http`, OpenAPI 3.1 + `oapi-codegen` strict server |
| Database | MariaDB 10.11, `sqlc` queries, `goose` migrations embedded |
| Frontend | React 19, TypeScript, Vite, TanStack Router and Query, Tailwind CSS 4, PWA |
| SMS | Twilio Messaging Service |
| Files | Cloudflare R2 (profile photos, database backups) |
| Edge and hosting | Cloudflare proxy with Authenticated Origin Pulls; systemd on a single Linux server, no Docker |
| CI | GitHub Actions: typecheck, lint, tests and build for both halves, against a real MariaDB |

## Repository layout

| Path | What |
|---|---|
| [`api/openapi.yaml`](api/openapi.yaml) | API contract, source of truth for server and client |
| [`cmd/dondeturno/`](cmd/dondeturno/) | the binary: `serve`, `migrate`, `seed`, `backup`, `grant-owner` |
| [`internal/`](internal/) | backend packages: auth, booking, people, schedule, SMS, jobs, media, HTTP server |
| [`db/`](db/) | migrations and SQL queries |
| [`web/`](web/) | the single-page app |
| [`design/`](design/) | approved screen designs, light and dark |
| [`deploy/`](deploy/), [`scripts/`](scripts/) | systemd units and operator scripts |
| [`docs/`](docs/) | architecture and setup |

## Getting started

- **Architecture and product rules:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Backend development** (run locally, codegen, adding endpoints): [DEVELOPMENT.md](DEVELOPMENT.md)
- **Frontend development** (mock mode, routes, texts, UI kit): [web/README.md](web/README.md)
- **Running your own instance** (Cloudflare, R2, Twilio, server): [docs/SETUP.md](docs/SETUP.md) and [deploy/README.md](deploy/README.md)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem privately, see [SECURITY.md](SECURITY.md).

## License

[GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a service, you must publish your changes under the same license.
