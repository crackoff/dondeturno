# Contributing

Thanks for your interest in DondeTurno.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): booking rules, roles and tenancy are decided there.

## Development

- Backend: [DEVELOPMENT.md](DEVELOPMENT.md)
- Frontend: [web/README.md](web/README.md)
- The API contract is [`api/openapi.yaml`](api/openapi.yaml). Change it first, then regenerate (`go generate ./internal/api`, and `go generate ./db` for SQL) and implement.
- Generated files (`internal/api/gen.go`, `internal/store/`) are never edited by hand.

## Pull requests

- Keep each pull request to one change, with tests for new behavior.
- CI must be green: Go build, vet and tests against MariaDB; web typecheck, lint, tests and build.
- User-facing texts: the student app has Spanish (Rioplatense) and English; the admin panel is Spanish only; the platform screens are English only.
- Never commit secrets or real personal data. Seed data uses made-up names and numbers.

By contributing you agree that your contribution is licensed under the [AGPL-3.0](LICENSE).
