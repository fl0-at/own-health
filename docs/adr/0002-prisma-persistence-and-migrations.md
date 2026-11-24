# ADR 0002: Prisma persistence and migrations

Status: accepted (2026-11-24)

## Context

SPEC §3.2 requires a pinned, supported Prisma release, its exact generation and migration
commands recorded here, committed migrations, a controlled deployment step, and separate
migration and runtime database privileges.

## Decision

### Version

**Prisma ORM 7.10.1** for `prisma`, `@prisma/client` and `@prisma/adapter-pg`, with `pg`
8.23.1 as the driver.

Prisma ORM 8 is a release candidate with a different data model file ("contract") and query
API. `npm install prisma` installs it today because the npm `latest` tag points at the
release candidate, so the version must always be given explicitly. Prisma documents that
version 7 receives fixes for 18 months after version 8 becomes generally available. The
authentication library's Prisma adapter supports versions 5 to 7 only.

### Configuration (Prisma 7 specifics)

- `packages/database/prisma.config.ts` configures the CLI. The connection URL is not in
  `schema.prisma`.
- Prisma 7 does not read `.env` files. The CLI takes its URL from `MIGRATION_DATABASE_URL`
  in the process environment.
- Generator `prisma-client` with an explicit `output` (`src/generated/prisma`). The
  generated client is plain TypeScript, is **not committed**, and is generated in CI and in
  the container build.
- The client always uses the `@prisma/adapter-pg` driver adapter; the application passes
  `DATABASE_URL` to `createPrismaClient()` explicitly.

### Commands

Run in `packages/database` (or through the root scripts).

| Purpose                                  | Command                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| Generate the client (no database needed) | `pnpm generate` (`prisma generate`)                                                         |
| Apply migrations (deployment, CI, tests) | `prisma migrate deploy`                                                                     |
| Show migration status                    | `prisma migrate status`                                                                     |
| Detect drift between database and schema | `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` |
| Render the SQL of a schema change        | the same command with `--script --output <file>` instead of `--exit-code`                   |

The step-by-step procedure for authoring a migration is in
`docs/operations/database-roles-and-migrations.md`. Two Prisma 7 behaviours to know:

- `prisma migrate diff` needs a syntactically valid `MIGRATION_DATABASE_URL` even when it
  does not connect (`--from-empty`); without one it prints nothing and exits 0.
- `--from-migrations` needs a shadow database. The migration role may not create databases,
  so the workflow diffs against a freshly migrated throwaway database instead.

Never against a deployment: `prisma db push`, `prisma migrate reset`, `prisma migrate dev`.

### Roles

Created once by `infra/postgres/initdb/10-ownhealth-roles.sh`:

| Role                 | Used by                      | Privileges                                                            |
| -------------------- | ---------------------------- | --------------------------------------------------------------------- |
| `postgres`           | the database container only  | superuser; never given to an application container                    |
| `ownhealth_migrator` | one-shot `migrate` container | owns schema `public` and all objects in it                            |
| `ownhealth_app`      | web application, admin CLI   | `SELECT/INSERT/UPDATE/DELETE` on tables, `USAGE` on sequences; no DDL |

The runtime role gets access to future tables through default privileges and has no access
to `_prisma_migrations`. `PUBLIC` cannot connect to the database.

### Hand-written SQL in migrations

Prisma cannot express CHECK constraints or privilege statements. They are appended to the
generated migration as reviewed SQL (see the end of `20261124170000_init/migration.sql`)
and covered by `packages/database/test/schema.test.ts`. Prisma ignores CHECK constraints
when diffing, so they do not cause drift.

Mind SQL's three-valued logic in CHECK constraints: a condition that evaluates to NULL
passes. Compare nullable columns with `IS [NOT] DISTINCT FROM` or explicit `IS NULL`. The
first version of `trackers_blood_pressure_builtin_check` had exactly this bug and was caught
by the integration test.

### Types on the wire

UUIDs are `uuid`, measurements `numeric(18, 6)`, instants `timestamptz(3)` (millisecond
precision, lossless through JavaScript `Date`). Decimals leave the server as canonical
decimal strings (`packages/domain/src/decimal.ts`), never as JavaScript numbers.

## Consequences

- Migration to Prisma 8 is a future, non-trivial task (new schema file and query API).
- Transaction, revision-counter and idempotency rules of SPEC §3.2 apply to the mutation
  services of later milestones; nothing in this slice writes diary data.
