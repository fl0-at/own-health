# OwnHealth — project rules for coding agents

OwnHealth is a private, self-hosted personal health diary ("Your health. Your data.").
`docs/SPEC.md` is the source of truth; read it completely before proposing changes. Where
this file and the specification disagree, the specification wins — say so instead of
silently picking one. `docs/STATUS.md` says what is implemented, verified and deferred.
Decisions are recorded in `docs/adr/`; add or amend an ADR when you change one.

## Architecture (do not replace)

- `apps/web`: Next.js App Router. Web UI plus explicit, versioned `/api/v1` Route Handlers.
  No separate API service. Server Actions are not the mobile API.
- `apps/mobile`: React Native with Expo tooling, Android only (not implemented yet).
- `packages/contracts`: Zod request/response schemas and the generated OpenAPI document.
- `packages/domain`: platform-neutral rules (decimals, time zones, tracker vocabulary).
- `packages/database`: Prisma 7 schema, migrations and client factory. Server-only.
- `packages/design-tokens`: platform-neutral design tokens; the web consumes them as CSS
  variables, Android will import the same values (`docs/design-system.md`).
- `infra`: Docker Compose (web, Caddy, PostgreSQL). `docs`: specification, ADRs, guides.
- pnpm workspaces only. No extra monorepo tooling, microservices or queues.

## Rules that are never relaxed

- Route Handlers are thin transport adapters. Authorisation and business rules live in
  framework-independent services under `apps/web/src/server`, shared by every entry point.
- Every Route Handler, Server Action and server-rendered read checks the session itself.
  `proxy.ts` is never the only gate. Enforce resource ownership explicitly in every query,
  even though v1 has one user.
- Prisma Client, database credentials and secrets never reach browser or mobile bundles.
  Server modules start with `import 'server-only'`. Prisma types are internal: they are
  not API contracts and not runtime validation.
- No caching of anything that can contain user data. `use cache` is forbidden (ESLint
  enforces it). Every `/api/v1` response uses the helpers in `src/server/http/responses.ts`,
  which set `Cache-Control: private, no-store`.
- Sessions are opaque and server-side, in Secure, HttpOnly, SameSite cookies. No tokens in
  `localStorage`/`sessionStorage`. State-changing cookie-authenticated requests must pass
  `hasTrustedOrigin`.
- No custom cryptography, session schemes or synchronisation protocols.
- No public registration and no default credentials. Accounts are created only by the
  administrative CLI.
- Logs go through `src/server/logging/logger.ts` and never contain secrets, credentials,
  session identifiers, e-mail addresses or health data.
- No analytics, telemetry, remote fonts, CDNs or other third-party requests.
- Measurements are exact: decimals are strings on the wire and `numeric` in PostgreSQL,
  never JavaScript floats. Never clamp or silently change a reading.
- Schema changes are committed Prisma migrations applied with `prisma migrate deploy`
  by the migration role. Never use `db push` or `migrate reset` outside a throwaway
  database. Constraints Prisma cannot express are reviewed SQL in the migration.
- PostgreSQL behaviour is tested against PostgreSQL (`pnpm test:integration`), never
  SQLite or mocks.
- Do not weaken a test, a type or a security check to make a build pass. Do not add
  placeholder endpoints or UI that imply an unfinished feature works.
- Fixtures and tests use synthetic data only.

## Web UI

`docs/design-system.md` describes the tokens, components, chart and accessibility rules.

- Confirmations use `useConfirm()` (`ConfirmDialog`). Never use `window.confirm`, `alert`
  or `prompt`; ESLint forbids them.
- Empty, error, expired-session and setup states use `StatePanel`. A failed load must
  never look like an empty diary.
- New components get a co-located CSS Module. `src/app/styles/*.css` holds only the
  global base, shell, forms and tables layers; do not grow it for one component.
- Use design tokens only (CSS variables from `@ownhealth/design-tokens`): no literal
  colours, spacing, radii or shadows. Add a colour's contrast pair to
  `CONTRAST_REQUIREMENTS` before using it.
- No clinical colours, thresholds, target bands, diagnoses or advice, and colour never
  carries meaning alone (shape, line style or text as well).
- Navigation lists only features that exist; no placeholder items.
- New pages and states are added to the walk in `test/browser/accessibility.spec.ts`
  (axe in both themes, 320 px reflow).

## Dependencies

- Versions are exact and live in the `catalog` of `pnpm-workspace.yaml`; commit
  `pnpm-lock.yaml`. Check current documentation before upgrading; do not rely on memory.
- Do not follow the npm `latest` tag for `prisma` (Prisma 8 is a different product line)
  or `typescript` (see ADR 0001).
- No dependency on Vercel, Expo cloud services, Prisma cloud services or any other hosted
  service.

## Commands

```bash
pnpm install --frozen-lockfile
pnpm check               # fast CI checks; generates Prisma Client (never committed)
pnpm build && pnpm check:bundle
pnpm test:integration    # needs Docker; starts a throwaway PostgreSQL 18
pnpm test:compose        # needs Docker; builds and exercises the real deployment
pnpm openapi             # regenerate packages/contracts/openapi/openapi.v1.json
```

## Branches and checkpoints

- Name a branch `fix/<name-of-fix>` for a bug fix, `feat/<name-of-feature>` for a new
  feature, `docs/<title>` for a documentation-only change, `refactor/<name>` for a change
  without behaviour change, `test/<name>` for tests only, or `chore/<name>` for build, CI,
  dependencies, tooling and housekeeping. Use the prefix of the change's main purpose.
- Until the 1.0 release (milestone 4d of `docs/implementation-plan.md`), build each
  milestone or checkpoint group on one branch named `milestone-<id>-<slug>`. The workflow
  after 1.0 is undecided; do not anticipate it.
- Never push to main. Merge through a pull request with a merge commit only after
  the "CI result" check is green. Delete the branch afterwards; for a milestone branch,
  tag the merge commit `milestone-<id>`.
- Run `pnpm check` before every push. Before declaring a checkpoint done, unset
  `OWNHEALTH_BROWSER_GREP` and run `pnpm verify`, `pnpm test:compose` and
  `pnpm test:restore` one after another.
- Do not commit unless asked. Report exact results for each gate.

Update `docs/STATUS.md` whenever you implement, verify or defer something. Never claim a
feature or security property without a test or a recorded manual verification.
