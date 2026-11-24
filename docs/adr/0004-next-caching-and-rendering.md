# ADR 0004: Next.js caching and rendering

Status: accepted (2026-11-24)

## Context

SPEC §3.1 forbids health data and sessions from entering any shared cache and forbids
relying on framework defaults. Next.js 16.4 offers two caching models; the project owner
chose **Cache Components** (`cacheComponents: true`), the model that becomes mandatory in
the next major version.

## Decision

1. `cacheComponents: true` and `partialPrefetching: true` are set explicitly in
   `next.config.ts`.
2. **Nothing opts into caching.** The `use cache` directive (all variants) and the
   `next/cache` helpers `cacheLife`, `cacheTag` and `unstable_cache` are forbidden by ESLint.
   Under Cache Components, anything not marked this way is computed per request.
3. **No static shell.** The root layout exports `instant = false` and awaits `connection()`,
   so every document is rendered at request time. This is required for the nonce-based
   Content Security Policy: Next.js documents that nonces are incompatible with a
   prerendered shell.
4. **Every `/api/v1` response sets `Cache-Control: private, no-store` itself** through
   `src/server/http/responses.ts`. A `headers()` rule in `next.config.ts` repeats it for
   `/api/*` as a backstop. Health handlers call `connection()` so that they are never
   prerendered at build time.
5. Login and logout end with a full document navigation (`window.location.assign`), which
   discards client-side router state and any preserved hidden routes.
6. The Route Handler error wrapper calls `unstable_rethrow` first: Next.js signals "this
   route needs a request" by throwing, and swallowing that would turn it into a 500.

### Session checks and HTTP status codes

With Cache Components, the response starts (status `200`) before code inside a page runs,
even with `instant = false`. A session check inside a page therefore cannot produce an HTTP
redirect; Next.js sends the redirect to the client inside the response instead. Next.js
documents this and recommends doing status-relevant checks in `proxy.ts`.

So there are two layers, with different jobs:

| Layer                                   | What it checks                      | Result when it fails                                     |
| --------------------------------------- | ----------------------------------- | -------------------------------------------------------- |
| `proxy.ts`                              | Is a session cookie present at all? | HTTP `307` to `/login` on the configured public origin   |
| Every page and Route Handler (database) | Is the session valid right now?     | Page: in-response redirect, nothing rendered. API: `401` |

The proxy check is a convenience and is **not** the authorisation boundary: a forged,
expired or revoked cookie passes it and is rejected by the database lookup. The proxy
builds its redirect from `OWNHEALTH_ORIGIN`, not from the request, because behind the
TLS-terminating reverse proxy the application only sees plain HTTP.

## Verification

`apps/web/test/integration`:

- `pages.test.ts`: cache headers of documents, CSP nonces per request, redirect behaviour
  for a missing and for an invalid cookie, no protected content in either case.
- `isolation.test.ts`: two owners, interleaved concurrent requests for JSON, HTML and
  client-navigation payloads; no response contains the other owner's identity; a replayed
  validator from one session never yields another session's content.
- `scripts/compose-smoke.mjs` repeats the cache-header and isolation checks through Caddy.

## Consequences

- **A page request with an invalid session cookie is answered with status `200`** and an
  in-response redirect instruction instead of an HTTP redirect. No protected content is
  sent (tested), but tools that only look at status codes will not see a redirect. This is
  a property of Cache Components; the previous caching model would return `307`.
- The tests assert Next.js' internal redirect marker (`NEXT_REDIRECT;replace;…`). Re-verify
  after every Next.js upgrade.
- `unstable_rethrow` and `instant` are recent APIs; both must be re-checked on upgrade.
- Adding any cached component later requires a new ADR and new isolation tests.
