# ADR 0003: Authentication and browser sessions

Status: accepted (2026-11-24)

## Context

SPEC §11.3 requires a maintained authentication library, Argon2id password hashing, opaque
server-side sessions in Secure/HttpOnly/SameSite cookies, CSRF and Origin protection, no
public registration and no default credentials.

## Decision

### Library

**Better Auth 1.7** with its Prisma adapter and e-mail/password sign-in. Alternatives were
ruled out: Lucia is deprecated, Auth.js v5 is still a beta, and `iron-session` keeps the
session in the cookie rather than server-side.

The library is used as a component, not as the application's HTTP surface:

- Its catch-all route is **not mounted**. The only authentication endpoints are the three
  explicit handlers `POST /api/v1/auth/login`, `POST /api/v1/auth/logout` and
  `GET /api/v1/auth/session` (SPEC §13).
- Login and logout dispatch in-process to the library's own request handler
  (`auth.handler`), not to its direct server API, because only the handler applies the
  library's rate limiting and request checks.
- The library's response body for sign-in contains the session token. It is never forwarded;
  the token reaches the browser only through `Set-Cookie`.

### Accounts

- Sign-up is disabled in the web application's auth instance, and no sign-up route exists.
- The administrative CLI (`admin create-user`) builds a separate, in-process instance with
  sign-up enabled and calls the library's own sign-up operation. It refuses to run when an
  account exists (v1 serves one person), enforces 12–128 characters, and takes the password
  only from a hidden prompt or standard input, never from arguments or the environment.
- E-mail is the login identifier. No e-mail is ever sent: there is no verification and no
  e-mail password reset.

### Passwords

Argon2id through `@node-rs/argon2`: 64 MiB memory, 3 iterations, parallelism 1, 32-byte
output, stored as a PHC string in `auth_accounts.password`. These exceed the OWASP minimum.
Benchmark on the deployment host before raising them; parameters are stored per hash, so
changing them does not invalidate existing hashes. Verification accepts only `$argon2id$`
hashes.

### Sessions

- Opaque random token, stored in `browser_sessions`, looked up in the database on every
  request. Cookie caching is disabled, so logout and revocation are immediate.
- Cookie `__Secure-ownhealth.session_token`: `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`,
  no `Domain` (host-only). The value is `token.signature` (HMAC with `OWNHEALTH_AUTH_SECRET`).
- Lifetime seven days from sign-in. Session lookups never re-issue the cookie, so a browser
  session ends at most seven days after it was created.

### CSRF and Origin

State-changing, cookie-authenticated requests must carry an `Origin` header equal to
`OWNHEALTH_ORIGIN` exactly; a missing header is rejected; `Sec-Fetch-Site`, when present,
must be `same-origin` (`src/server/http/origin.ts`). The login body must be
`application/json`, which a cross-site form cannot produce. The library applies its own
origin check to the dispatched request as well. `OWNHEALTH_ORIGIN` must be a plain origin;
wildcards are rejected because the library would treat them as patterns.

### Rate limiting

The library's limiter, in memory: five sign-in attempts per minute per client address. The
address comes from `X-OwnHealth-Client-IP`, which the reverse proxy always overwrites.

## Consequences and residual risks

- **Session tokens are stored unhashed.** Someone who can read the database (or a backup)
  and also knows `OWNHEALTH_AUTH_SECRET` can forge a session cookie. Rotating the secret
  invalidates all cookies. Keep backups encrypted (SPEC §12).
- **Rate-limit state is per process** and resets on restart. Behind Docker's port
  publishing every client may appear with the same address, so the limit is effectively
  global: an attacker can lock the owner out of signing in for a minute at a time, but
  cannot try more than five passwords per minute.
- **No self-service password reset.** Recovery uses `admin reset-password`; the command
  replaces the Argon2id hash and revokes every browser session. `admin revoke-sessions`
  independently invalidates all browser sessions without changing the password.
- **Password only.** Sufficient for loopback or LAN use. SPEC §11.3 requires MFA or
  passkeys before any public deployment.
- The library owns the shape of four tables. Unused OAuth columns in `auth_accounts` and
  the unused `auth_verifications` table exist because its schema requires them.
