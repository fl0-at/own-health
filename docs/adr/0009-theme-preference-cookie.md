# ADR 0009: Per-device theme preference cookie

Status: accepted (2026-11-29)

## Context

The web UI is dark-first with a light theme and follows `prefers-color-scheme` by default.
A user may override that choice. The override must apply on the very first paint, under
the nonce-based CSP (ADR 0004), without an inline script and without storing anything but
the theme choice. `localStorage` is forbidden in web code, and a client-only preference
cannot be rendered by the server, so the page would first paint in the wrong theme.

## Decision

- The override is the cookie `ownhealth-theme` with the value `dark` or `light`, and nothing
  else. "System" deletes the cookie. Any other value is ignored (`parseThemeCookie`).
- The root layout reads it and server-renders `<html data-theme="…">`. The design tokens
  apply the light palette for `[data-theme='light']` or, without the attribute,
  `prefers-color-scheme: light`. No script runs before first paint, so there is no flash and
  no CSP exception.
- The theme control (`components/theme-select.tsx`) writes the cookie with
  `document.cookie`, so it is not `HttpOnly`. Attributes:

  | Attribute | Value                                                                 |
  | --------- | --------------------------------------------------------------------- |
  | Domain    | none (host-only)                                                      |
  | Path      | `/`                                                                   |
  | SameSite  | `Lax`                                                                 |
  | Secure    | set whenever the page is served over HTTPS (always in the deployment) |
  | Max-Age   | 31 536 000 seconds (one year); `Max-Age=0` when "System" is chosen    |
  | HttpOnly  | not set: the control writes it, and the value is not sensitive        |

- The cookie belongs to the device, not the account. It is not linked to a session or user
  and survives sign-out on purpose, so the login page uses the same theme.
- Server-side, the value is only compared against the two theme names. It never reaches
  logs, the database or the API.

## Consequences

- Choosing a theme was the only state the web app kept outside the server session.
  The language cookie `ownhealth-locale` ([ADR 0012](0012-localisation.md)) has the same
  attributes and is likewise validated server-side, against the catalogue registry.
  Unlike the theme, it mirrors an account setting: the login response sets it when the
  account language was chosen by the user.
- The Android app will store its own per-device choice (platform preferences), not
  synchronise this cookie.
- Tests: `apps/web/test/browser/shell.spec.ts` checks the attributes in Chromium over
  HTTPS; `apps/web/test/integration/pages.test.ts` checks that the server renders a valid
  choice and ignores anything else.
