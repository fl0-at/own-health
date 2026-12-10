# ADR 0012: Locale preference and message catalogues

Status: accepted (2026-12-08). Milestone 2d is finished (checkpoints 2d.1–2d.8): the
catalogue package, the checks, the locale setting and the language controls (2d.1–2d.3),
the shell, login and shared states (2d.4), the dashboard, charts and built-in tracker
names (2d.5), the diary forms, Settings and error mapping (2d.6–2d.7), and the German
review, language walks and final gates (2d.8) ([STATUS](../STATUS.md)).

## Context

SPEC Amendment A §17.4 requires English and German, with the language taken from the
user's setting, a validated cookie, then `Accept-Language`, then English. URLs carry no
locale prefix. Error codes are mapped to text on the client. Decimal input follows the
language strictly. Reports use the same catalogues. Tests cover German flows and axe in
both languages. Adding a further language must be a catalogue-only change. Plurals must
be correct for languages with up to six CLDR categories, such as Russian and Polish. The
model is shared with the later Android app.

The app is private and authenticated, so the locale is a preference, not a route
segment. Pages are dynamic and never cached (ADR 0004), and the CSP forbids inline
scripts other than the nonce-bearing ones Next.js emits.

## Decision

### Library: use-intl

The web app uses **use-intl** (MIT, maintained with next-intl, no remote calls). It
provides:

- ICU MessageFormat, with plurals through `Intl.PluralRules`;
- `IntlProvider` and `useTranslations` for client components;
- `createTranslator` (`use-intl/core`) for server components and route handlers;
- type-safe keys through `AppConfig.Messages` declaration merging;
- no routing, middleware or URL prefix, which suits a preference-based locale.

next-intl was the alternative. Its routing and middleware are unneeded without a URL
prefix, and its request configuration duplicates what `getRequestLocale` does here.
**Switch to next-intl** if one of these becomes true:

- server components need its `getTranslations`/`getFormatter` request APIs beyond a
  thin wrapper;
- a Next.js upgrade makes our request-scoped `cache()` resolution unreliable;
- static rendering of localised pages becomes necessary, which ADR 0004 currently
  rules out.

The messages stay in the same ICU format, so a switch changes only the wiring.

### Catalogues: `packages/i18n`

- `packages/i18n/catalogues/<tag>.json` holds one file per language, nested keys plus
  `$meta` (`locale`, `name` as an autonym, `englishName`, `direction`). `en.json` is the
  source catalogue.
- The package is platform-neutral (no `fs`, no React, no server-only code; enforced by
  ESLint and `scripts/check-boundaries.mjs`). It validates catalogues, builds a registry,
  negotiates locales and creates the test locales. The web server reads the files from
  disk (`apps/web/src/server/i18n/catalogues.ts`): from `OWNHEALTH_CATALOGUE_DIR` when
  set (an absolute path; anything else stops start-up), otherwise from
  `../../packages/i18n/catalogues` relative to `apps/web`, the working directory in
  development and tests. The container image sets it to
  `/app/packages/i18n/catalogues`. The PDF renderer (milestone 4c) and
  Android will consume the same JSON.
- Keys are lowercase dotted paths by area and purpose (`language.label`,
  `errors.<problem code>`, `trackers.<registry key>.name`, `units.<unit>.short`).
  Components call `t()` with the full literal key, so the unused-key check can find it.
  Only the `errors`, `trackers` and `units` namespaces are looked up dynamically; tests
  cover each of them completely.
- Messages are whole sentences. No string concatenation; values, counts and
  user-supplied names (tracker names, file names) are ICU arguments, never spliced into
  text and never translated. Markup uses ICU tags (`<b>…</b>`).
- Locale tags are language-only (`de`, not `de-AT`). Regional formats are a later setting.
- German uses "du", with neutral wording wherever possible. Each language has a
  glossary (`packages/i18n/glossary/<tag>.md`).

### Registry and validation

- The available languages are exactly the valid catalogue files found at start-up.
  Source code never lists a language; a test fails if a shipped non-English tag
  appears as a literal in source.
- At start-up, each catalogue is checked for JSON syntax, `$meta`, a language-only tag
  that matches the file name, left-to-right direction, key syntax, ICU syntax,
  placeholder, selector and tag parity with English, and the exact CLDR plural
  categories of the language.
- **An invalid non-English catalogue** is skipped and logged
  (`i18n.catalogue.skipped`, file name and error count only); the app stays up. **An
  invalid English catalogue** stops start-up (`i18n.catalogue.fatal`;
  `instrumentation.ts` exits).
- At run time, missing keys fall back to English. CI is strict: every key in every
  locale, no extra keys, no unused source keys, generated key types up to date,
  messages for every problem code, every built-in tracker and every unit.
- **Test locales** exist only when `OWNHEALTH_TEST_LOCALES=1`:
  - `en-XA`, a pseudo-locale with accents, about 40 % expansion, brackets and
    placeholders intact;
  - `ru-x-test`, a plural test locale. It rewrites every plural to the Russian
    categories one, few, many and other, and marks each branch.
- The container image refuses `OWNHEALTH_TEST_LOCALES` at build time (`next.config.ts`)
  and at start-up. A test asserts that no Compose file or Dockerfile sets it.

### Locale setting and resolution

- Settings schema version 2 adds `locale` (a well-formed tag) and `localeSource`.
  Migration `20261208000000_settings_locale` upgrades existing rows to version 2.
  `localeSource` has three values:
  - `default`: never chosen; the locale value is not used;
  - `inferred`: written once at sign-in from `Accept-Language` while the source is
    `default`, whenever a catalogue matches, including English (the stored default
    value), so a later sign-in with another browser language does not replace it;
  - `user`: chosen in Settings.
- `PATCH /api/v1/settings` with `schemaVersion: 2` takes one of these changes, and
  version 1 requests cannot change the language:
  - `changes.locale` sets the source to `user`. A tag without a valid catalogue is
    rejected with `400 unsupported_locale`. The database CHECK accepts any well-formed
    tag, so adding a language needs no migration.
  - `changes.localeSource: 'default'` means "use the browser language".
- Resolution order (`resolveLocale`), each candidate checked against the registry.
  Stored tags (account and cookie) must name an available locale exactly; an
  unavailable one is skipped, never truncated into another catalogue:
  1. the account locale with source `user`;
  2. the cookie;
  3. the account locale with source `inferred`;
  4. `Accept-Language`, using RFC 4647 lookup with truncation;
  5. English.
- The cookie `ownhealth-locale` follows ADR 0009. It is per device, has the same
  attributes and is not HttpOnly. Its value is validated for form and then against the
  registry. It lets signed-out pages (login, expired session) use the chosen language.
  It is written:
  - by the login language picker;
  - after a language is saved in Settings, or deleted for "browser language";
  - by the login response when the account source is `user`.
- The root layout renders `<html lang="…" dir="ltr">` and provides the messages and the
  Settings time zone to client components.
- The language control sits on the login page, below the sign-in card, and in Settings
  in the "Display and units" form. Each option shows its autonym with a matching `lang`.

### Numbers, dates and units

- The API, the database, exports and Android sync stay canonical: decimal strings with
  `.`, ISO instants, IANA zones and canonical unit codes.
- Input is strict per language (`parseLocalizedDecimal` in `packages/domain`). Only the
  language's decimal separator is accepted, with no thousands separators. Every failure
  shows one generic message: "use the decimal separator of your language, no thousands
  separators" (`common.decimalFormat`). Diary entry forms (numeric weight and custom
  trackers) and the Settings height fields use it, and edit forms prefill in the
  language's format. Leading and trailing whitespace is ignored in every numeric field
  (decimals, counts, durations and the height fields); a space inside a number
  ("72 ,5", "1 0") is still rejected.
- A draft records the language it is written in. When the UI language changes, typed
  decimals are rewritten into the new language's format with the same digits
  (`relocalizeDecimalInput`: "72.5" becomes "72,5"), so the text shown, the format hint
  and what is parsed always agree. Keeping the old language instead would reject a
  correction typed in the new format and contradict the hint. Text that is not a
  decimal in the old language is left as typed. An uncertain save is retried with its
  retained envelope and never reparsed from the draft.
- Display uses `formatExactDecimal`, which formats the integer part through
  `Intl.NumberFormat` on a `BigInt`. Stored values never pass through floats.
  `decimalPluralCategory` selects plural forms from the exact displayed value. The
  `Intl` formatters and plural rules are cached per language and options.
- Dates and times use `Intl` with the Settings time zone. Durations use
  `durationParts` and catalogue messages. Unit labels come from `units.*` for units the
  application defines (Settings units, blood pressure, built-in trackers); a custom
  tracker's unit is shown exactly as the user typed it.

### API errors, tracker names, reports and exports

- API problem responses keep a canonical English `message` for logs and API clients.
  Clients show `errors.<code>` from the catalogue through one mapper (`problemKey`);
  a code the client does not know maps to `errors.unknown`. The server's English
  `message` is never shown. A unit test renders every `ProblemCode` in each shipped
  language. Client state keeps message descriptors (key and values), not text, and
  components translate them at render time.
- Built-in tracker names are shown from `trackers.<registry key>.name`. A stored name
  is used only for custom trackers or when a user renames a built-in tracker. The
  stored name is nullable for built-in trackers (2d.5, migration
  `20261215000000_builtin_tracker_names`): a check constraint keeps it required for
  custom trackers, built-in trackers still carrying their English default name are
  reset to `NULL` (with a version bump), and any other stored name is kept as the
  user's choice. The API returns `name: null` for such trackers; clients resolve the
  display name from the registry key.
- Reports have their own language setting (SPEC §10.1) and use the same catalogues.
- CSV and JSON export headers and field names stay canonical English. They are a data
  format, not UI.

### Guarding against untranslated text

The ESLint rule `ownhealth/no-literal-ui-string` (`eslint-rules/`) is an error for every
file ESLint lints, tests and scripts included, with no baseline and no exemptions. It
flags user-visible literals:

- text;
- text in expression containers;
- text-bearing attributes;
- `confirm({ … })` texts.

There is no baseline or per-file exception. During extraction (2d.4 to 2d.7) a
shrinking per-file baseline listed the text that predated localisation; it reached zero
and was deleted at 2d.7. The only allowed word is the product name.

### Localised page titles and `htmlLimitedBots`

Page titles come from the catalogue in `generateMetadata`, which is asynchronous. By
default Next.js streams such metadata into `<body>` for browsers and blocks only for
known bots. During client navigation and date-range changes the streamed `<title>` could
be missing for a moment, and axe reported `document-title`. `next.config.ts` sets
`htmlLimitedBots: /.*/`, so metadata is resolved before the response is sent for every
user agent and `<title>` always sits in `<head>`. The cost is that the first byte waits for
the title, which needs only the request locale and the in-memory catalogue. Revisit this if
a page title ever needs slow data.

### Out of scope

- Right-to-left languages. The registry rejects `direction: rtl`. New CSS uses logical
  properties so that RTL can be added later.
- Regional or 24-hour format preferences.
- Android work. Android will read the same catalogue files; its build-time conversion
  is decided by the Android ADR.

## Consequences

- Adding a language is a new catalogue file plus its glossary
  ([guide](../i18n/adding-a-language.md)). No code, migration or configuration changes.
- Every new UI string needs an English key and a translation in each shipped catalogue,
  or CI fails.
- Every web UI string is in the catalogues (2d.7); a German user sees German text
  throughout. Measurements, zone names and user-entered names are shown as stored.
- Tests: `packages/i18n` (validation, plurals, negotiation, registry,
  `scripts/catalogues.test.ts`); `apps/web/src/server/i18n/*.test.ts` (disk loader,
  catalogue-only language, test-locale refusal, plural test locale through use-intl);
  settings unit and integration tests; the ESLint rule tests; and the Compose smoke
  check of the German login page from the built image.
- Browser tests run the web server with `OWNHEALTH_TEST_LOCALES=1` (never the image):
  - the full state walk with axe runs in English and German, both themes, at desktop,
    phone and 320 px;
  - `en-XA` runs at phone width and 320 px, checking reflow and truncation;
  - a smoke loop renders the login page and the dashboard in every catalogue on disk;
  - German and `en-XA` review screenshots are captured with `OWNHEALTH_SCREENSHOTS`.
    Expected texts are read from the catalogue of the language under test. Existing
    English tests pin the browser to `en-US`.
