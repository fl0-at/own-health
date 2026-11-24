# OwnHealth

**Your health. Your data.**

OwnHealth is a private, self-hosted personal health diary: blood pressure, weight,
cigarettes and custom trackers, with a web UI, a companion Android app that works offline,
and reports for your GP. It runs on your own machine with Docker Compose. No subscription,
no analytics, no third-party services.

It is a diary, not a medical device: it records what you enter and never diagnoses.

> **Status: foundation only.** Today you can deploy OwnHealth, create the account, and sign
> in and out. There are **no diary features yet** — no trackers, entries, charts, reports,
> synchronisation or Android app. [`docs/STATUS.md`](docs/STATUS.md) lists exactly what is
> implemented, what was verified and how, and what is deferred.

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
pnpm generate               # Prisma Client; generated, never committed
pnpm lint && pnpm typecheck && pnpm check:boundaries && pnpm test:unit
pnpm build && pnpm check:bundle
pnpm test:integration       # starts a throwaway PostgreSQL 18 in Docker
pnpm test:compose           # builds and exercises the real deployment over HTTPS
```

`pnpm verify` runs everything except `test:compose`.

To run the web application locally, open a shell that has a throwaway, migrated database
configured, create an account in it, and start the development server:

```bash
node scripts/with-dev-db.mjs -- bash      # on Windows: -- pwsh
pnpm --filter @ownhealth/web admin create-user
pnpm --filter @ownhealth/web dev          # http://localhost:3000
```

The database, including that account, is removed when the shell exits.

## Repository layout

| Path                 | Contents                                                             |
| -------------------- | -------------------------------------------------------------------- |
| `apps/web`           | Next.js web UI, `/api/v1` Route Handlers, server services, admin CLI |
| `apps/mobile`        | Placeholder for the Android app (not implemented)                    |
| `packages/contracts` | API schemas (Zod) and the generated OpenAPI document                 |
| `packages/domain`    | Platform-neutral measurement rules and fixtures                      |
| `packages/database`  | Prisma schema, migrations and client factory (server-only)           |
| `infra`              | Docker Compose, Dockerfiles, Caddy and PostgreSQL configuration      |
| `docs`               | Specification, architecture decisions, threat model, operator guides |
| `scripts`            | Verification and development helpers                                 |

## Documentation

- [`docs/SPEC.md`](docs/SPEC.md) — the specification; the source of truth
- [`docs/STATUS.md`](docs/STATUS.md) — implemented, verified, deferred
- [`docs/implementation-plan.md`](docs/implementation-plan.md) — milestones and next steps
- [`docs/adr/`](docs/adr) — architecture decisions and their consequences
- [`docs/threat-model.md`](docs/threat-model.md) — threats, controls, residual risks
- [`docs/operations/`](docs/operations) — first run, local HTTPS, database roles and migrations
- [`packages/contracts/openapi/openapi.v1.json`](packages/contracts/openapi/openapi.v1.json) — API description

## Security

OwnHealth is self-hosted, not end-to-end encrypted: the server can read what it stores.
Authentication is password-only at this stage, which is why the default deployment is
reachable from the local machine only. Do not expose it to a network you do not control.
See the [threat model](docs/threat-model.md) for the residual risks.
