# ADR 0001: Architecture and dependency baseline

Status: accepted (2026-11-24)

## Context

`docs/SPEC.md` §3 fixes the architecture: Next.js App Router with `/api/v1` Route Handlers,
PostgreSQL with Prisma, React Native with Expo for Android, and shared contracts and domain
packages. It also requires supported stable dependencies, verified against current
documentation at implementation time, pinned, with committed lockfiles.

## Decision

A pnpm workspace with these packages and no additional monorepo tooling:

| Path                 | Role                                                                  |
| -------------------- | --------------------------------------------------------------------- |
| `apps/web`           | Web UI, `/api/v1` Route Handlers, server services, administrative CLI |
| `apps/mobile`        | Android app (boundary and build strategy only so far, see ADR 0007)   |
| `packages/contracts` | Zod schemas and the OpenAPI document generated from them              |
| `packages/domain`    | Platform-neutral rules and fixtures                                   |
| `packages/database`  | Prisma schema, migrations, client factory (server-only)               |

Workspace packages export TypeScript sources directly (no build step); Next.js transpiles
them, Vitest and `tsx` load them as-is.

### Pinned versions

Checked on 2026-11-24 against the npm registry and each project's documentation. Exact
versions live in the `catalog` of `pnpm-workspace.yaml`.

| Component         | Version                          | Why this one                                                                        |
| ----------------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| Node.js (target)  | 24 LTS (image `24.23.0`)         | Newest LTS line Prisma ORM 7 documents as supported (`^20.19`, `^22.12`, `^24.0`)   |
| pnpm              | 12.23.0                          | Current stable                                                                      |
| TypeScript        | 6.0.3                            | `typescript-eslint` 8 supports `<6.1.0`; TypeScript 7 is not supported by it yet    |
| Next.js / React   | 16.5.0 / 19.3.1                  | Current stable                                                                      |
| Prisma            | 7.10.1 (CLI, client, pg adapter) | See ADR 0002. The npm `latest` tag of `prisma` is a Prisma 8 release candidate      |
| Better Auth       | 1.7.29                           | See ADR 0003. One patch behind `latest`, which was hours old when this was pinned   |
| `@node-rs/argon2` | 2.2.2                            | Argon2id with PHC strings, prebuilt binaries                                        |
| Zod / zod-openapi | 4.6.7 / 6.0.3                    | Current stable; `zod-openapi` 6 targets Zod 4                                       |
| Vitest            | 5.1.2                            | Current stable                                                                      |
| ESLint            | 10.16.0                          | ESLint 9 is end-of-life                                                             |
| PostgreSQL        | 18.7                             | Newest major listed as supported by Prisma ORM 7. PostgreSQL 19.0 is not listed yet |
| Caddy             | 2.11.9                           | Current stable                                                                      |

Container images are pinned by digest.

### Supply-chain settings

- `minimumReleaseAge: 4320` (three days): pnpm never resolves a release younger than that.
- `allowBuilds`: only `prisma`, `@prisma/engines` and `esbuild` may run install scripts.
- `saveExact: true`.
- **Advisories (#22):** Dependabot alerts and Dependabot security updates, not a
  `pnpm audit` step or workflow. Both use the GitHub Advisory Database, alerts arrive
  when an advisory is published rather than on a schedule, and a new advisory does not
  fail unrelated pull requests. The dependency graph reads the whole lockfile, transitive
  packages included. Version updates and their review: [`dependency-updates.md`](../dependency-updates.md).
- **Overrides:** a security override in `pnpm-workspace.yaml` is scoped to the parent
  that pins the vulnerable version (`parent>child`) and registered with that parent's
  version in `scripts/check-overrides.test.mjs`. The test fails once the lockfile
  resolves another version of the parent, so the override is reconsidered in the same pull
  request: removed if the new parent no longer needs it.

## Consequences and known deviations

- **Node 24, not 26.** Prisma 7 prints an unsupported-version warning on Node 26. Node 26
  works in practice (the local verification of this slice ran on 26.12), but the container
  images and CI use Node 24. Revisit when Prisma documents Node 26 support.
- **No `eslint-config-next`.** It bundles `eslint-plugin-react`, `-import` and `-jsx-a11y`,
  which do not declare ESLint 10 support, while ESLint 9 is end-of-life. The configuration
  uses `@next/eslint-plugin-next` and `eslint-plugin-react-hooks` directly. Accessibility
  linting (`jsx-a11y`) is deferred until it supports ESLint 10; track this before the UI
  grows in milestone 2.
- **Prisma 7 is the previous major line** once Prisma 8 is released; see ADR 0002.
- Upgrades are deliberate: check the current documentation, change the catalog, run the
  full verification (`pnpm verify`, `pnpm test:compose`).
