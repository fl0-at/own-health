# OwnHealth

**Your health. Your data.**

OwnHealth is a private, self-hosted personal health diary. The web UI provides a
blood-pressure diary/dashboard, cross-tracker history and an overview with numeric, count
and duration detail summaries. Additional trackers are created through the API; tracker
management UI, purpose-specific trackers, an offline Android app and GP reports remain
planned. OwnHealth runs on your own machine with Docker Compose. No subscription, no
analytics, no third-party services.

It is a diary, not a medical device: it records what you enter and never diagnoses.

**About AI:** this project is developed with heavy use of AI for programming, auditing
and review. The product itself contains no AI features: it uses no AI models or services
and sends none of your data to one. An MCP server, which would let an AI assistant of your
choice read or write your diary, may be added in the future; that is undecided, and this
note will say so before it happens.

> **Status: BP web diary available.** You can add, edit and delete blood-pressure readings,
> review history, and view timezone-aware summaries and charts. Other trackers, reports,
> synchronisation and the Android app are not implemented. See the [BP diary guide](docs/blood-pressure-diary.md)
> and [`docs/STATUS.md`](docs/STATUS.md) for what is implemented, verified and deferred.
> Encrypted backups, isolated restore, password reset and session revocation are available
> as operator commands; see the [backup and recovery guide](docs/operations/backup-and-restore.md).

## Run it

You need Docker with Compose v2.

```bash
cp .env.example .env        # then replace every placeholder; see the guide
docker compose --env-file .env -f infra/compose.yaml up -d --build --wait
docker compose --env-file .env -f infra/compose.yaml run --rm admin create-user
```

Then trust the local certificate and open `https://localhost:8443`. The full procedure,
including how to generate the secrets, is in
[`docs/operations/first-run.md`](docs/operations/first-run.md); certificate trust is in
[`docs/operations/local-https.md`](docs/operations/local-https.md).

There is no default account and no registration page. The deployment listens only on this
machine (`127.0.0.1`), and PostgreSQL is never published.

## Develop

Requirements: Node.js 24 LTS, pnpm 12.23.0, Docker (for the integration tests).

```bash
pnpm install --frozen-lockfile
pnpm check                  # fast checks, including Prisma Client generation
pnpm build && pnpm check:bundle
pnpm --filter @ownhealth/web exec playwright install chromium  # once, for local browser tests
pnpm test:integration       # throwaway PostgreSQL 18 + HTTP and direct-app browser tests
pnpm test:compose           # builds and exercises the real deployment over HTTPS
pnpm test:restore           # isolated encrypted backup, restore and recovery drill
```

Keep `pnpm check` and the fast steps in `.github/workflows/ci.yml` in sync; a unit
test checks their commands and order. `pnpm verify` runs everything except
`test:compose` and `test:restore`.
The Playwright suite uses the Next.js app directly over loopback HTTP; `test:compose`
separately exercises the deployed Caddy stack over verified HTTPS.

To run the web application locally, open a shell that has a throwaway, migrated database
configured, create an account in it, and start the development server:

```bash
node scripts/with-dev-db.mjs -- bash      # on Windows: -- pwsh
pnpm --filter @ownhealth/web admin create-user
pnpm --filter @ownhealth/web dev          # http://localhost:3000
```

The database, including that account, is removed when the shell exits.

## Repository layout

| Path                     | Contents                                                             |
| ------------------------ | -------------------------------------------------------------------- |
| `apps/web`               | Next.js web UI, `/api/v1` Route Handlers, server services, admin CLI |
| `apps/mobile`            | Placeholder for the Android app (not implemented)                    |
| `packages/contracts`     | API schemas (Zod) and the generated OpenAPI document                 |
| `packages/domain`        | Platform-neutral measurement rules and fixtures                      |
| `packages/design-tokens` | Platform-neutral design tokens (colours, spacing, type, elevation)   |
| `packages/database`      | Prisma schema, migrations and client factory (server-only)           |
| `infra`                  | Docker Compose, Dockerfiles, Caddy and PostgreSQL configuration      |
| `docs`                   | Specification, architecture decisions, threat model, operator guides |
| `scripts`                | Verification and development helpers                                 |

## Documentation

- [`docs/SPEC.md`](docs/SPEC.md) — the specification; the source of truth
- [`docs/STATUS.md`](docs/STATUS.md) — implemented, verified, deferred
- [`docs/blood-pressure-diary.md`](docs/blood-pressure-diary.md) — using the BP diary and dashboard
- [`docs/design-system.md`](docs/design-system.md) — tokens, themes, components, chart and accessibility rules
- [`docs/implementation-plan.md`](docs/implementation-plan.md) — milestones and next steps
- [`docs/adr/`](docs/adr) — architecture decisions and their consequences
- [`docs/threat-model.md`](docs/threat-model.md) — threats, controls, residual risks
- [`docs/operations/`](docs/operations) — first run, HTTPS, database roles, backup and recovery
- [`docs/claude-code-action.md`](docs/claude-code-action.md) — Claude review and `@claude` in GitHub Actions
- [`packages/contracts/openapi/openapi.v1.json`](packages/contracts/openapi/openapi.v1.json) — API description
- [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) — bundled third-party material and its licences
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — issues, pull requests and the checks every change must pass

## Security

OwnHealth is self-hosted, not end-to-end encrypted: the server can read what it stores.
Authentication is password-only at this stage, which is why the default deployment is
reachable from the local machine only. Do not expose it to a network you do not control.
See the [threat model](docs/threat-model.md) for the residual risks.

To report a vulnerability, use GitHub's private vulnerability reporting, not a public
issue. [`SECURITY.md`](SECURITY.md) explains how, what is in scope and what to expect.

## Licence

[MIT](LICENSE). Bundled third-party material (the Source Sans 3 font and Phosphor icon
data) keeps its own licence; see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and
[ADR 0024](docs/adr/0024-project-licence.md).
