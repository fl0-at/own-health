# Status

Last updated: Claude in GitHub Actions, PR #38 (2026-12-13).

This document separates what is **implemented**, what was **verified** and how, and what is
**planned**. Only items in the "Implemented" section are implemented; plans and the
specification do not imply that a feature exists.

**About AI:** this project is developed with heavy use of AI for programming, auditing and
review; the entries below record what was checked and how. The product itself contains no
AI features. An MCP server may be added in the future; that is undecided.

## Implemented

### Claude in GitHub Actions (PR #38, 2026-12-13)

- **Workflows:** [`claude-review.yml`](../.github/workflows/claude-review.yml) reviews a
  pull request when it is opened, marked ready for review or reopened, skipping drafts and
  Dependabot. [`claude.yml`](../.github/workflows/claude.yml) answers `@claude` in issue
  comments, pull request comments, diff comments and reviews, only from the owner or a
  collaborator. Guide: [`claude-code-action.md`](claude-code-action.md).
- **Action:** `anthropics/claude-code-action` v1.0.296, pinned to its commit SHA. It is
  the newest release at least seven days old, the cooldown Dependabot applies.
- **Permissions:** nothing at workflow level. Both jobs work with a token of the Claude
  GitHub App, so Claude acts as `claude[bot]` and its pushes start CI; each job's own
  token has `contents: read` and `id-token: write` for the exchange. The review requests
  read access to contents and issues and write access to pull requests; `@claude` write
  access to contents, pull requests and issues.
- **Tools:** fixed lists in both jobs (`--permission-mode default` for the review,
  `acceptEdits` for `@claude`) instead of the action's auto mode, after the first review
  pointed out that `@claude` reads other people's text with a token that can write.
  `@claude` can edit, commit, push to the branch of the run, and run read-only `git` and
  `gh` commands. On a pull request it can also read the workflow runs and job logs (the
  action's CI tools, with `actions: read` on the job's own token) to debug CI.
- **Model:** the review runs on Claude Opus 5.5 (`--model claude-opus-5-5`); `@claude`
  on Claude Code's default.
- **Authentication:** the secret `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`).
- **Limits:** a newer trigger cancels the running job for the same pull request or
  issue; time limits of 30 (review) and 45 (`@claude`) minutes.
- **Set up:** the secret `CLAUDE_CODE_OAUTH_TOKEN`, `oven-sh/setup-bun@*` in the Actions
  allow-list (checked through the API), and the Claude GitHub App on the repository.
- **Verified:** the first review ran on PR #38 (with `GITHUB_TOKEN`, before the switch to
  the app) and posted its summary. It ran on Claude Code's default, `claude-sonnet-5-5`:
  6 turns, 24 seconds, an equivalent API cost of $0.12, no denied tool calls. It said
  itself that it had not checked several things, so the review now runs on Claude Opus 5.5.
- **Not verified yet:** both workflows with the app token, the review on Claude Opus 5.5,
  and `@claude` at all, including CI debugging. The app
  token exchange needs the workflows on `main`; then a test on a throwaway draft pull
  request.

### Advisories and override guard (PR #37, 2026-12-13)

Closes #22.

- **Advisories:** Dependabot alerts and Dependabot security updates, with no `pnpm audit`
  step or workflow. ADR 0001 ("Supply-chain settings") and the threat model's
  "Compromised dependency" row record the decision and why:
  - both use the GitHub Advisory Database;
  - alerts arrive when an advisory is published;
  - a new advisory does not fail unrelated pull requests.

  The dependency graph reads the whole lockfile, transitive packages included. No alerts
  so far, in any state.

- **Override guard:** `scripts/check-overrides.test.mjs` (in `pnpm test:unit`) registers
  each `overrides` entry with the version of the parent it was written for
  (`'@prisma/config>effect'` for `@prisma/config` 7.10.1). It reads the overrides from
  `pnpm-lock.yaml`, where pnpm records the ones it applied without comments;
  `pnpm install --frozen-lockfile` fails when they differ from `pnpm-workspace.yaml`
  (`ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`, checked with pnpm 12). It fails when:
  - the lockfile resolves another version of that parent;
  - an override is missing from the registry;
  - an override is global rather than scoped as `parent>child`. Like pnpm, it splits a
    key only at a `>` that does not follow `@`, a space or `|`, so a range such as
    `effect@>=3.0.0 <3.22.1` counts as global.

  Further tests feed it those cases and expect each to fail, and check that the
  shared reader in `scripts/workspace-files.mjs` (also used by the catalog sync test)
  skips no entry: comments at any indentation and after a value are skipped, and any
  other line it cannot read fails.

- **Guide:** points to the override test, and says to use "Update branch" when
  Dependabot ignores a `@dependabot rebase` comment, as it did once on #27.
- **Dependabot PRs #26 to #29** were merged on 2026-12-13, with CI green on each head and
  on `main` after the last merge: `setup-node` 7.2.0, PostgreSQL 18.7 with a new digest
  in the backup image and the Compose files, Node.js 24.23.0 in the images and CI.

### Dependabot catch-all exclusions and Next.js 16.5 (PRs #35 and #36, 2026-12-13)

- **Refresh takeover:** after PR #33 merged, Dependabot refreshed its open pull requests.
  The refresh of the `npm-minor-and-patch` pull request took every minor and patch update
  it matched, `next` and `@types/react` included, without the specificity check of a full
  run. Its result, #35, superseded the `next` and `react` group pull requests (#34, #31).
  PR #36 makes `npm-minor-and-patch` exclude every family package (`exclude-patterns`,
  with wildcards), so each package can land in only one group.
- **Rebasing:** Dependabot rebases a branch by itself only on a conflict, not when it is
  merely behind `main`. [`dependency-updates.md`](dependency-updates.md) now says to
  comment `@dependabot rebase`, or use "Update branch" on a branch with your own commit.
- **Next.js 16.5 bundle check (#35):** Next.js 16.5 writes
  `page_client-reference-manifest.js` as a script that assembles the manifest from shared
  path prefixes, so `check:bundle` could no longer read it with a regular expression.
  The check now runs each manifest, the build's own output, in an empty `node:vm` context
  and reads `globalThis.__RSC_MANIFEST`. This reads the 16.4.6 format too, checked against
  a local 16.4.6 build. A manifest without `entryJSFiles` now fails the check.
- **Bundle sizes with Next.js 16.5.0:** login 152.8 KiB gzip (budget 155, was 150.8),
  signed-in pages up to 277.8 KiB (budget 285, was 276.2). CI passed on #35 with all four
  browser shards.

### First Dependabot run and exact group names (PR #33, 2026-12-13)

Dependabot ran right after PR #23 merged and opened PRs #26 to #32.

- **Verified from the job logs:**
  - Dependabot installs pnpm 12.23.0 from `packageManager` and reads `minimumReleaseAge`
    from `pnpm-workspace.yaml`. It logs that the 7-day cooldown already satisfies it.
  - The Compose job reads all four `infra/compose*.yaml` files; it finds the four
    `ownhealth-*` images and skips them.
  - The `node >=25` ignore rule applies to suffixed tags: the Node.js update proposed
    24.23.0-trixie-slim.
  - The cooldown held back `next` 16.5.1 (five days old) and proposed 16.5.0.
  - Dependabot alerts: none, in any state.
- **CI:** five of the seven pull requests passed. The `next` group (#30) and the
  `npm-minor-and-patch` group (#32) failed the catalog sync test, as intended: each bumped
  only one of `next` and `@next/eslint-plugin-next`.
- **Cause and fix:** Dependabot does not put a package in the first group it matches. It
  picks the group it finds most specific, and it ranked `npm-minor-and-patch` above the
  wildcard `@next/*` ("belongs to more specific group 'npm-minor-and-patch'"). The family
  groups now list exact names: `@prisma/client`, `@prisma/adapter-pg`,
  `@next/eslint-plugin-next` and `@formatjs/icu-messageformat-parser`.

### Dependabot (PR #23, 2026-12-13)

- **Configuration:** [`.github/dependabot.yml`](../.github/dependabot.yml) checks npm (the
  pnpm workspace, from the root), GitHub Actions, the Dockerfiles in `infra/docker` and the
  Compose files in `infra` weekly, with at most five open pull requests per ecosystem, the
  label `dependencies`, and a cooldown of seven days, which is longer than pnpm's
  `minimumReleaseAge` of three days.
- **Groups:** packages released together share one pull request, majors included
  (`prisma` with `@prisma/client` and `@prisma/adapter-pg`, `next` with
  `@next/eslint-plugin-next`, React, `use-intl` with `@formatjs/icu-messageformat-parser`),
  listed by exact name (see "First Dependabot run" below). Other minor and patch updates are grouped per ecosystem; other majors get
  one pull request each.
- **Exclusions:** ADR 0001's version exclusions are `ignore` rules: Prisma 8, TypeScript
  6.1 and later (`typescript-eslint` 8 supports `<6.1.0`), Node.js 25 and later,
  PostgreSQL 19 and later. The locally built `ownhealth-*` images are ignored too.
- **Catalog sync test:** `scripts/check-catalog-sync.test.mjs` (in `pnpm test:unit`)
  fails if the lockfile holds any `@formatjs/icu-messageformat-parser` other than the
  catalog's version, which `intl-messageformat` uses, or if `next` and
  `@next/eslint-plugin-next` differ.
- **Literal base images:** Dependabot does not resolve `ARG` defaults, so
  `infra/docker/Dockerfile` names the Node.js image in one `node-runtime` stage that
  `base` and `web` start from, and `caddy.Dockerfile` names Caddy in its `FROM` line.
  Nothing passed those build arguments, so the images built are unchanged.
- **CI on Dependabot pull requests:** the workflow runs on `pull_request` and reads no
  secret (the build uses literal sentinel values), so Dependabot's read-only token is
  enough. CI passed on the first version of PR #23.
- **Review:** [`dependency-updates.md`](dependency-updates.md): "CI result" green with the
  full browser suite, one merge at a time, changelog and full verification for majors,
  versions repeated outside Dependabot's files (Node.js, PostgreSQL, Caddy, pnpm), and
  release-age failures, including a temporary exact-version exception for urgent security
  fixes.

### Public readiness (PR #21, 2026-12-12)

Preparation for making the repository public. No product behaviour changes.

- **Licence:** MIT ([`LICENSE`](../LICENSE), [ADR 0024](adr/0024-project-licence.md)),
  declared in the root and every workspace `package.json`. Compatible with the bundled
  Source Sans 3 (OFL-1.1) and the Phosphor icon data (MIT). The web and tools images now
  both carry `LICENSE` and `THIRD_PARTY_NOTICES.md` (the tools image had neither, although
  it contains the source, the icon data and the font package); two new Compose smoke
  checks assert this for each image.
- **Policies:** [`SECURITY.md`](../SECURITY.md) (private vulnerability reporting, scope,
  the threat model's residual risks, response times for a one-person project) and
  [`CONTRIBUTING.md`](../CONTRIBUTING.md) (issues welcome, pull requests after discussion,
  the same checks for AI-assisted contributions), both linked from the README.
- **Branch names:** `fix/<name-of-fix>`, `feat/<name-of-feature>`, `docs/<title>`,
  `refactor/<name>`, `test/<name>` and `chore/<name>` (build, CI, dependencies, tooling),
  in `CONTRIBUTING.md` and the agent instructions. `milestone-<id>-<slug>` branches with a
  `milestone-<id>` tag on the merge commit apply to milestones until the 1.0 release
  (milestone 4d); the workflow after 1.0 is undecided.
- **AI note:** the README and this file state that the project is developed with heavy AI
  assistance and that the product contains no AI features.
- **Third-party notices:** the Phosphor entry points to the design system and ADR 0023
  instead of the deleted `ui-rework.md`. A new section says which npm dependencies are
  compiled into the client and server (React, Next.js, use-intl with intl-messageformat;
  d3 and visx are only in the Prisma CLI, not in the client bundle), where their licences
  are, and which further notices a published container image would need (`sharp`/libvips,
  `elkjs`, the Debian base image).
- **Dependency audit:** `pnpm audit` reported one critical, three high and one low
  advisory, all in development or CLI tooling. `cross-spawn` 7.0.6 → 7.1.2 (via
  `foreground-child` in the Prisma CLI) and `minimatch` 11.0.9 → 11.0.12 (via ESLint)
  resolve within ranges their parents already declare, so only the lockfile changed.
  `effect` (via `@prisma/config`) needs the only override, `'@prisma/config>effect': 3.22.6`
  in `pnpm-workspace.yaml`: `@prisma/config` 7.10.1 pins 3.20.0 exactly, and no stable
  Prisma 7 release after 7.10.1 exists (Prisma 8 is excluded, ADR 0001). Remove the
  override when Prisma is upgraded past it. `pnpm audit` now reports no known
  vulnerabilities. An automated audit is tracked in
  [#22](https://github.com/fl0-at/own-health/issues/22).
- **Verification** (2026-12-12, Windows host):
  - `pnpm check` passed before every commit.
  - `pnpm verify` on `19590ca`: unit tests, build, bundle check (sign-in 150.8 KiB,
    signed-in pages up to 276.2 KiB gzip), migrations with the seeded upgrade and no drift,
    bootstrap 18, database 67, HTTP 122, browser 121 passed and 11 screenshot-only tests
    skipped. The review fixes after it change only documentation, the Dockerfile's tools
    stage and the Compose smoke test, which the two runs below cover.
  - `pnpm test:compose` with the review fixes: 56 of 56 checks passed, including the
    `LICENSE` and notices checks for both images (54 before they were added).
  - `pnpm test:restore` with the review fixes: passed.
  - Secret scans over all refs on `19590ca`: gitleaks found no leaks in 152 commits with
    content; trufflehog found 0 verified secrets and 105 unverified hits, all deliberate
    fixtures (the CI bundle-leak sentinel on `db.invalid`, test URLs on `db` and
    `health.example.test`). `.env` has never been committed.

### CI performance (PR #18, 2026-12-12)

Goal: faster CI without removing, skipping or loosening any check. The single verify job
spent about 24 of its 28 minutes in the browser suite (`accessibility.spec.ts` alone
15–22 min), with every other step queued in front of it.

- **Parallel jobs:** `verify` (generate, lint, format, types, boundaries, unit tests,
  sentinel build and bundle check; unchanged order, so the CI sync guard still applies),
  `integration` (migrations, bootstrap, database, HTTP), four `browser` shards and
  `deployment` (unchanged). The integration job and each shard build without any secret
  and start their own throwaway PostgreSQL. `scripts/run-integration.mjs` selects the part
  with `OWNHEALTH_INTEGRATION_PART` (`database` or `browser`); unset, it runs every suite.
- **Browser shards of equal duration:** Playwright's `--shard` splits by test count in file
  order and would put every accessibility walk into one shard. With
  `OWNHEALTH_BROWSER_SHARD=k/n` the runner lists all tests (`playwright test --list`),
  assigns each to one shard from estimated durations (`scripts/browser-shards.mjs`) and
  runs shard k with `--test-list`. `pnpm verify` refuses both variables. When slow tests are
  added, update the estimates there: a missing estimate makes shards uneven, never
  incomplete.
- **CI result:** one aggregate check that fails unless every job passed and the merged blob
  reports show that every listed browser test was assigned to exactly one shard and ran
  exactly once, passing or skipped by the test itself. It is the only check the `main`
  ruleset requires.
- **Next.js build cache:** the integration job restores and saves `apps/web/.next/cache`
  (key: OS, Node, lockfile, commit); the shards only restore it. Builds there take 4–8 s
  instead of 24–32 s. The sentinel build in `verify` stays a cold build.
- **Not adopted:** two Playwright workers per 2-vCPU runner (2 shards × 2 workers): each
  shard was only about 1.2 times faster, CI took 12.2 min, and a 5 s visibility assertion
  in `header-regression.spec.ts` timed out under the CPU contention (reverted; raising
  timeouts would loosen the tests). Caching Playwright browsers (the download is about
  8.5 s; the 19 s of apt packages would not be cached) and Docker layers for the Compose
  smoke test (never on the critical path) were not added.

Measured on GitHub-hosted `ubuntu-24.04` runners (2 vCPUs; speed varies by up to 1.5×
between runs). "Time to result" runs from the first job's start to the last job's end;
billed minutes round each job up to the minute.

|                                                                                 | Runs                                  | Time to result (min / median / max) | Billed minutes per run (min / median / max) |
| ------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------- | ------------------------------------------- |
| Before: one verify job + deployment                                             | 13 (2026-12-08 to 12-12, PR and main) | 23.0 / 27.6 / 34.1 min              | 28 / 34 / 40                                |
| Parallel jobs, one browser job (`010a5ec`)                                      | 1                                     | 20.8 min                            | 33                                          |
| Four shards + build cache (`066afd1`, `c7345ad`, `b1ee778`, `01a7116`; same CI) | 7 (6 passed)                          | 7.7 / 9.3 / 10.3 min                | 41 / 46 / 48                                |
| Two shards × two workers (`4914b7f`, reverted)                                  | 1 (failed)                            | 12.2 min                            | 36                                          |

The counts run through the run on `01a7116` (48982887369); later runs on this PR are not
included. Six of the seven runs of the final setup passed, with 121 browser tests passed
and 11 screenshot-only tests skipped, each exactly once; shards took 6.9–9.8 min. The run
on `b1ee778` (48981818908) failed in the known intermittent forced-colours focus check at
phone width (the Tracker select was not focused after Shift+Tab, Tab, in the
"history with every tracker archived" state), recorded under milestone 2d below since 2d.7
from serial runs. Sharding does not change the test or its single worker; the intermittent
remains open and is tracked in
[#19](https://github.com/fl0-at/own-health/issues/19).

Historical note: the runs above were measured while the repository was private, when
Actions minutes counted against a monthly allowance. The parallel setup costs about 12 more
runner minutes per run (46 instead of 34, including about 4 from per-job rounding), and
skipping jobs for documentation-only changes was rejected: no recent PR was
documentation-only, and a per-push skip would have to check that the previous commit's CI
result passed, or a documentation-only push after a failed run would turn CI green. Public
repositories run on standard runners free of charge and with 4 vCPUs instead of 2, so the
shard and worker split can be measured again there.

### Milestone 2e UI rework, steps 1–12 (2026-12-10 to 2026-12-11)

Plan and decisions: [implementation plan 2e](implementation-plan.md#2e-ui-rework),
[design system](design-system.md) (the working spec `ui-rework.md` was merged into it and deleted at step 12), [ADR 0023](adr/0023-icon-data-and-chart-rendering.md).

- **Bundle budget (step 1):** `check:bundle` measures client JavaScript per page (gzip):
  baseline 379–383 KiB for signed-in pages, 149 KiB for sign-in; budgets 390 and 155 KiB.
  After step 8: 385.7–389.0 KiB and 153.7 KiB. After step 11 (Recharts removed):
  271.2–274.6 KiB and 153.7 KiB; the signed-in budget is lowered to 285 KiB. After step 12
  (one module per icon): 272.9–276.1 KiB and 150.8 KiB. Baseline screenshots:
  `apps/web/screenshots/rework-0` (608 PNGs, git-ignored).
- **Colour (step 2):** neutral themes (white; off-black `#121212`), Iris accent
  `#4B4FC0` / `#A9ACFF`, new `hover` and `selected` roles; `accentSubtle`,
  `dangerSubtle` and `successSubtle` retired; callouts are neutral with a 3 px rule. The
  series tokens are interim neutral inks. Brand mark and sparkline bars no longer use the
  accent.
- **Elevation and radius (step 3):** no shadows; levels are surface colours plus a
  hairline; radius `lg` 12, `xl` 16.
- **Default range (step 4):** 14 days; presets 7, 14, 30, 90, 365.
- **Icons foundation (step 5):** `@ownhealth/icons`, one named export per Phosphor icon
  (Regular, plus Fill for selected states), generated from `@phosphor-icons/core` 2.1.1
  with a freshness test; `<Icon>` in `components/ui/icon.tsx`; `iconSize` token; MIT
  notice.
- **Header (step 6):** a 44 px theme button with a three-option panel on every layout; the
  same choice on the sign-in page and in Settings → Appearance. On desktops at least
  32 rem tall the signed-in identity sits at the bottom of the sidebar.
- **Type (step 7):** `pageTitle` 28/32 600 for page headings; key figures `kpiCompact`
  32/40 on phones and `kpi` 40/44 from the tablet breakpoint; `caption` 13/16 at weight 400. The stressed phone banner stays at 107 px (390) and 101 px (320) in en, de and
  en-XA; the first stress leaving less than 10 px of headroom moved from 0.28em to
  0.22em (en-XA, 320 px).
- **Icon swap (step 8):** every hand-drawn icon is replaced by Phosphor (Regular; Fill
  only for the current navigation item, the current Settings link and the chosen theme);
  tracker icons: heartbeat (blood pressure), scales (weight), coffee, cigarette, and by
  kind chart-line, timer and hash. The heart brand mark is the only hand-authored icon
  (`components/ui/brand-mark.tsx`). Icon sizes are unchanged. The icons were one module, so
  the sign-in page carried about 3 KiB of shell icons it does not draw; one module per
  icon would then have put Settings at 390.4 KiB, over budget (split at step 12,
  [ADR 0023](adr/0023-icon-data-and-chart-rendering.md)). `check:bundle` now lists every
  page also when one is over budget. An icon in a button no longer shrinks beside a long
  label (`.button > svg`): under the en-XA stress the row actions squeezed theirs to zero
  width, which the old icons also did, unseen.
- **Measured after step 8 (en, de, en-XA; stressed shell text):** banner 107 px at 390 and
  101 px at 320, unchanged from step 7; bottom bar at most 79 px, except en-XA at 320 px
  (95 px, "Add reading" on three lines; 94 px was the estimate at step 7). The navigation
  icons are 20 × 20 px as before.
- **Chart foundation and BP chart (steps 9–10):** `dashboard/bar-layout.ts` (bar width,
  individual or daily, exact daily means; unit-tested) and `PressureChartCard`: one SVG
  bar per reading or, when a day's readings do not fit, per day's exact average; outlined
  bars where diastolic ≥ systolic; dashed and dotted mean lines; a readout row with
  keyboard navigation and a polite live region; forced-colour styles. `dataInk`
  (muted Iris, the shared data colour; the selected bar is full Iris plus a ring),
  `meanLine` and `chartBaseline` (neutral) tokens.
- **One data-mark rule (2026-12-10):** every chart (BP bars, pulse and numeric points,
  count and duration bars, sparklines, legend swatches) draws data in `dataInk`; the
  active mark is full accent plus a ring; mean lines, baselines and grid stay neutral. The
  `series*` tokens are removed.
- **Charts without Recharts (step 11):** every chart shares one SVG frame, `DayChart`
  (`dashboard/day-chart.tsx`): day slots, value grid, mean lines, readout row, one tab stop
  with arrow keys, live region and forced-colour styles, taken out of the BP chart. Pulse,
  numeric and weight values are 2 px value ticks (a lone or stacked tick spans 70 % of its
  day slot, 4 to 12 px); a day's ticks stand side by side or,
  when they do not fit, one above the other with a note (`placeTicks()`, unit-tested), so
  nothing is averaged on the client. Count and duration are zero-based filled bars (duration
  was outlined) with a 4 px outlined square at an observed zero; the explicit
  `missingDays: 'zero'` policy still draws a dotted placeholder that is never a data mark.
  Tracker axes use round steps (`scalarAxis()`, unit-tested) and label widths that fit the
  ticks. Review fix (PR #10): from 10,000 on, compact labels rounded to whole thousands
  (`10K, 11K, 11K`, and `13K` for 12,500); `axisTickFormatter()` now keeps the
  significant digits the step needs, and a unit test checks that the labels are exact and
  distinct in en, de and en-XA. The readout replaces the Recharts tooltips; chart groups are named like the old
  `role="img"` charts (numeric: "… values in …"). `MeasurementChart`, `ChartLegend` and
  `chart-series.ts` are deleted, and Recharts is no longer a dependency. Sparklines already
  followed the data-mark rule and are unchanged.
- **Polish (step 12):** card padding 16/20/24 px and section gaps 24/32 px by breakpoint
  (`--card-padding`, `--section-gap`). Secondary buttons are transparent with the hover
  fill; disabled buttons and fields use the hover fill and muted text instead of opacity;
  fields take the card colour and the sunken fill on raised surfaces (`--field-fill`);
  an invalid field has a 2 px danger border; the measurement inputs are 48 px tall. Every
  error and success message leads with WarningCircle or CheckCircle. Empty and error
  states are left-aligned and stacked with a 32 px icon, a plain card or an error callout
  (no dashed border or sunken fill), and keep their icon on phones. Motion: the sheet
  rises (phones) or slides in (wider) over `durationSlow` 280 ms, only under
  `prefers-reduced-motion: no-preference`; button and navigation colour transitions are
  removed. The current bottom-bar item has a 2 px accent line on its top edge instead of
  the pill, and the Add circle is 32 px. The icon generator writes one module per icon
  behind a barrel (sign-in 153.8 → 150.8 KiB, signed-in pages +1.4 KiB). The working spec
  `ui-rework.md` is merged into [design-system.md](design-system.md) (colour roles,
  "Controls and surfaces", chart conventions) and deleted.
- **Test changes (step 12):** the sheet geometry checks (phone, desktop, short viewport)
  wait for the sheet's entrance animation before measuring. The accessibility walk shows
  the profile form from its top before the "settings save failure" state: with the
  narrower phone card padding, clicking Save left the inches field half under the sticky
  header (de, 320 px), which axe reports as an obscured target (`target-size`).
- **Measured after step 12 (en, de, en-XA; stressed shell text):** banner 107 px at 390
  and 101 px at 320, unchanged; bottom bar 65–75 px, except en-XA at 320 px (91 px, down
  from 95 px; "Add reading" still on three lines). The navigation icons stay 20 × 20 px.

Verification on 2026-12-11, same host, after step 12 (the milestone's final gate):
`pnpm check` passed (unit tests: 204 web, 151 design-tokens, 3 icons, 173 domain, 48 i18n,
40 contracts). A full `OWNHEALTH_SCREENSHOTS=rework-7 pnpm test:integration` passed 18
bootstrap, 67 database and 122 HTTP tests and 127 of 132 browser tests; the five failures
were the two test issues above (sheet geometry measured mid-entrance; the axe walk in
de at 320 px, dark and light), and all five passed after the fixes. Screenshots in
`apps/web/screenshots/rework-7` (git-ignored) were reviewed for empty and error states,
the entry sheet, the bottom bar and the en-XA 320 px stress. Then `pnpm verify` (no
browser filter) passed, including `pnpm build`, `pnpm check:bundle` and 121 browser tests
(the 11 screenshot-only tests skip without `OWNHEALTH_SCREENSHOTS`); `pnpm test:compose`
passed 54 of 54 checks and `pnpm test:restore` passed. Step 11 had passed `pnpm check`
and a full screenshot run (132 of 132 browser tests) on the same day.

### PR #5 catalogue directory in the container (Copilot claim)

- Claim checked: Copilot said the container cannot find the catalogues because
  `process.cwd()` is `/app`. It is wrong. The generated standalone
  `apps/web/server.js` calls `process.chdir(__dirname)` (line 12), so the relative path
  resolves to `/app/packages/i18n/catalogues`. That directory holds `de.json` and
  `en.json`. Shown on the `web` target built from the unchanged tree: `GET /login` with
  `Accept-Language: de` returned 200 with `<html lang="de">`. The container logged only
  the Next.js start lines and no `i18n.catalogue.*` event. The `chdir` behaviour is
  unchanged.
- Hardening: new optional `OWNHEALTH_CATALOGUE_DIR`
  (`resolveCatalogueDir` in `apps/web/src/server/i18n/catalogues.ts`).
  - Unset: falls back to the existing `../../packages/i18n/catalogues` relative to
    `apps/web` (local development and tests).
  - Set: must be an absolute path without surrounding spaces or NUL. Anything else,
    including an empty value, logs `i18n.catalogue.fatal` with `reason:
"invalid_directory"` and no value, and stops start-up.
  - A missing absolute directory stops start-up as before (`reason: "unreadable"`).
  - The Dockerfile `web` stage sets it to `/app/packages/i18n/catalogues`.
  - ADR 0012 now describes this.
  - Unit tests: fallback, absolute path, six refused values, a missing directory, and
    `getCatalogueRegistry` reading the configured directory.
- Compose smoke test (`scripts/compose-smoke.mjs`, Language step), three new checks:
  - the web container's logs contain no `i18n.catalogue.fatal`;
  - inside the container, `OWNHEALTH_CATALOGUE_DIR` is `/app/packages/i18n/catalogues`
    and contains `en.json`;
  - negative control: the built web image started with
    `OWNHEALTH_CATALOGUE_DIR=/app/packages/i18n/missing` (no network, read-only) must
    exit non-zero and log `i18n.catalogue.fatal`.

  The existing German login check (`Accept-Language: de-AT`) also fails with a wrong
  path, because the server exits at start-up.

- Verification (2026-12-10, Windows, Docker Desktop; no commit):
  - `pnpm check` passed. Unit tests: 22 root; design tokens 107, contracts 40, domain
    173, i18n 48, web 166 (5 new).
  - Rebuilt `web` image, probed by hand:
    - default: German login page, no fatal event;
    - `/app/packages/i18n/missing`: exit 1,
      `{"event":"i18n.catalogue.fatal","reason":"unreadable","errorName":"Error"}`;
    - relative `packages/i18n/catalogues`: exit 1, `reason: "invalid_directory"`;
    - a directory holding only `en.json`: a German request rendered `lang="en"`, so
      the configured path is the one read.
  - `pnpm test:compose`: **54 of 54** checks passed, including the three new ones.
    Stack, volumes and images were removed.
  - Not run: `pnpm verify`, `pnpm test:integration`, `pnpm test:restore`.

### PR #5 trackers.spec chooser race (CI failure)

- CI failed `trackers.spec.ts` (scalar kinds add, edit, notes, backdating, bounds and
  delete) at the "Choose a tracker" assertion. The error context showed the "Add a
  blood-pressure reading" form open while the History filter already listed all four
  trackers: "Add reading" was clicked before the client had applied the tracker
  directory, so the diary machine knew only blood pressure and opened its form directly.
- Test-side fix, no product change: new `trackerDirectoryReady(page, names, language)` in
  `test/browser/support/trackers.ts`. It waits with web-first assertions until the
  History "Tracker" filter (rendered from the same diary-machine tracker list that
  `openSheet` uses) is enabled, has an option for each named active tracker, and has
  exactly `names.length + 1` options. No timeouts, retries or sleeps were added and no
  assertion was weakened.
- Applied wherever trackers are seeded or created and the chooser is then expected:
  `trackers.spec.ts` (the failing test), `tracker-screenshots.spec.ts`,
  `settings.spec.ts` (API-created Weight and Custom kg, then the History chooser) and the
  shared `walkTrackerViews` walk (accessibility and language walks). The other "Add
  reading" clicks (diary, history, shell, time zones, screenshots, accessibility) are on
  accounts with only blood pressure and expect its form directly. The second test in
  `trackers.spec.ts` and the archived branch of `walkTrackerViews` already wait through
  `selectOption` on a seeded tracker's option.
- Open product question, not implemented: "Add reading" opens the blood-pressure form
  while the directory is still loading.
- Verification (2026-12-10, Windows, fresh production build; no commit):
  - `pnpm check` passed: 22 root checks; unit tests: design tokens 107, domain 173,
    contracts 40, i18n 48, web 161.
  - `OWNHEALTH_BROWSER_GREP='(trackers|diary|history|settings)\.spec\.ts'` through
    `pnpm test:integration`: **45 passed**; bootstrap 18, PostgreSQL 67, HTTP 122.
  - Reproduction, using an uncommitted temporary route that delayed
    `GET /api/v1/trackers` by 2 s (since removed): without the wait the failing test failed
    3/3 at the same "Choose a tracker" assertion as CI. With the wait it passed 3/3.
  - With uncommitted temporary CDP CPU throttling at 6x (since removed) and
    `OWNHEALTH_BROWSER_REPEAT=10`, all of `trackers.spec.ts` passed **20/20** in 8.5
    minutes. Throttling alone did not reproduce the race: 10/10 passed without the wait.
    The race depends on when the directory response arrives, not on client CPU speed.

### PR #5 review findings (Copilot review of fbb7671)

- Bottom navigation: `BottomNav` measures its rendered height with a `ResizeObserver`
  and writes it through the CSSOM (allowed by the CSP, unlike a `style` attribute) to
  `--bottom-nav-space`. `.app-content` bottom padding and `html`
  `scroll-padding-block-end` use it; the fixed `--bottom-nav-height` is only the minimum
  and the fallback before the first measurement. New header regression test (en-XA with
  the shell text stress at 320 px, German at 390 px, on Settings): the property matches
  the bar, and neither the focused last control nor, at maximum scroll, any content in
  `main` is covered by the bar.
- Exact-decimal helpers (`packages/domain/src/locale-decimal.ts`) cache
  `Intl.NumberFormat` per language and grouping, the decimal separator per language and
  `Intl.PluralRules` per language and fraction digits. A unit test spies on both
  constructors and checks that repeated formatting, parsing and plural selection do not
  construct new ones.
- Drafts across a language change. Chosen approach: rewrite on change, not "keep the
  old language". The draft records its language (`formLocale` in the diary machine,
  `locale` in the Settings height draft); a language change rewrites typed decimals to
  the new format with the same digits (`relocalizeDecimalInput`), so what is shown, the
  format hint and what is parsed always agree. Keeping the old language would reject a
  correction typed in the new format. One-tap records outside the draft use the current
  UI language. The diary machine now looks up a retained (uncertain) envelope before
  any boundary check or parse and resends it unchanged. Tests: 72.5 typed in English,
  switched to German, shows "72,5" and saves `72.5`; uncertain create and uncertain
  correction retried after the switch send the identical envelope, and the adapter
  builds a mutation only once; domain tests for the rewrite (sign, trailing zeros,
  invalid text left unchanged).
- Unit labels: `unitLabel(unit, origin, t)` translates only units the application
  defines (`'application'`: Settings and blood-pressure units) and units of built-in
  trackers; a custom tracker's unit is shown exactly as typed. Every caller passes its
  origin. Tests in German: a custom tracker with unit `bpm` shows `bpm` (label, entry
  summary and chart unit); the built-in blood-pressure pulse shows `S/min`.
- Contracts: in the built-in tracker create branch `name` may be omitted and is
  normalised to `null`. The OpenAPI document was regenerated; the contract test adds a
  built-in create without a name (accepted, parsed as `null`) and a custom create
  without name and key (rejected).
- Verification (Windows, Docker Desktop, production build; no commit):
  - `pnpm check` passed (unit tests: root 22; design tokens 107, contracts 40, domain
    173, i18n 48, web 161).
  - `pnpm build` and `pnpm check:bundle` passed (33 files, 1608 KiB, 22 markers).
  - `pnpm test:integration` with `OWNHEALTH_BROWSER_GREP` =
    `header-regression|german|settings|diary|trackers|accessibility`: bootstrap 18,
    PostgreSQL 67, HTTP 122 passed; browser 76 passed, 1 skipped (screenshot capture),
    2 failed: axe target-size on the dashboard Retry in the German 320 px walk. The
    taller measured padding changed where the shorter failed page clamped its scroll,
    leaving the first error under the sticky header. The walk now scrolls to the top
    before that state (as the Settings walk does); the check itself is unchanged. Rerun
    with grep `accessibility`: bootstrap 18, PostgreSQL 67, HTTP 122, browser 25 of 25
    passed.
  - Not run for this round: `pnpm verify`, `pnpm test:compose`, `pnpm test:restore`.

### PR #5 review findings (Copilot review of fcf5b5b)

- Catalogue loading (`apps/web/src/server/i18n/catalogues.ts`): each file is read on its
  own. An unreadable non-English catalogue is skipped and logged as
  `i18n.catalogue.skipped` with only its file name; an unreadable `en.json` still stops
  startup. Two unit tests in `catalogues.test.ts` (reads made to fail with a directory)
  also check that the log line contains no directory path.
- Date-range panel: its maximum height is the measured space from the panel's top to
  the visible bottom navigation (or the viewport bottom), set as `--range-panel-space`
  while it is open. The old limit subtracted both bars twice and left about 16 px at
  568 × 320 (computed, not rerun). On short phone screens the panel uses the width:
  presets in one row, Apply beside the dates. New header regression test at 568 × 320
  landscape in English and German: the panel lies between trigger and navigation, and
  every preset, both dates and Apply can be scrolled into view, are hit-testable and do
  not overflow.
- Sign-in inference records the first negotiated language while the language source is
  `default`, English included; units are still inferred only from an explicit region.
  New PostgreSQL tests: no write without a matching catalogue (`*`, an invalid tag,
  `fr`); a first inferred English is kept when a later sign-in negotiates German.
- OpenAPI: tracker creation is a union of a named custom tracker and a built-in tracker
  (nullable name); the settings PATCH is a union on `mode` and `schemaVersion` (v1:
  units and zone; v2: `locale` or `localeSource: 'default'`). The document was
  regenerated; a contract test checks that Zod and the document accept and reject the
  same 11 cases. A non-empty `changes` object is still enforced only at run time.
- ICU parity (`packages/i18n/src/icu.ts`): signatures distinguish plain, number, date and
  time arguments, and select case keys must match English, including nested selects.
  Plural categories stay per language. New tests include `{value}` → `{value, number}`
  and `yes` → `ja`.
- Locale resolution: a stored account or cookie tag must match an installed catalogue
  exactly; only `Accept-Language` is truncated. New test: an `en-XA` cookie with only
  `en` and `de` installed is ignored.
- Decision: `/api/v1` is not released, and v1 may change until the first release
  (ADR 0011, ADR 0022). Nullable tracker names and settings schema 2 stay without a
  compatibility layer.
- Verification (Windows, Docker Desktop, production build; no commit):
  - `pnpm check` passed (generation, lint, formatting, typecheck, boundaries, unit
    tests: 22 root; design tokens 107, contracts 40, domain 162, i18n 48, web 156).
    ESLint now ignores `apps/web/screenshots/**` (git-ignored local screenshot and review
    output); Prettier already skipped it through `.gitignore`.
  - `pnpm build` and `pnpm check:bundle` passed.
  - `pnpm test:integration` with
    `OWNHEALTH_BROWSER_GREP='header-regression|german|catalogues|accessibility|settings'`:
    bootstrap 18, PostgreSQL 67, HTTP 122 and 65 browser tests passed (one screenshot
    capture skipped). This is not full browser verification; `pnpm verify`,
    `pnpm test:compose` and `pnpm test:restore` were not run.

### Source Sans 3 as the UI font and layout-test baseline

- **Font.** The interface uses Source Sans 3 (Adobe, OFL-1.1), self-hosted from
  `@fontsource-variable/source-sans-3` 5.3.2. The version is pinned in the catalog. It was
  published 2026-12-06T13:27Z, about 82 h before adoption, so it clears the 72 h
  `minimumReleaseAge`. `apps/web/src/app/styles/base.css` declares one upright
  variable `@font-face` (weights 200–900, `font-display: swap`) per subset, with the
  package's `unicode-range` copied verbatim. The bundler copies the files to
  `/_next/static/media/`. They are same-origin, so the existing CSP `font-src 'self'`
  covers them and no CDN or remote request is involved. `next/font` was not used because
  it renames the family, and the shared token must say `Source Sans 3`.
- **Subsets.** latin (28 KB), latin-ext (60 KB), cyrillic (18 KB), cyrillic-ext (11 KB)
  and greek (14 KB). Browsers download a subset only for pages containing its
  characters: English and German load latin only, and en-XA adds latin-ext. Cyrillic
  covers the planned Serbian and Ukrainian. Greek was added as another European
  language. Vietnamese, greek-ext and the italic files are not bundled.
- **Glyph coverage** was checked with fontkit against the woff2 files, character by
  character, for English, German (including ẞ), French, Dutch, Spanish, Italian,
  Portuguese, Danish, Norwegian, Swedish, Icelandic, Faroese, Polish, Czech, Slovak,
  Hungarian, Romanian, Croatian, Slovenian, Lithuanian, Latvian, Estonian, Maltese,
  Turkish, Welsh, Russian, Ukrainian, Serbian, Bulgarian, Belarusian, Macedonian and
  Greek. All passed. Not in the font: `⟦ ⟧` (en-XA brackets), `≤ ≥` and `← →`. These
  fall back to a system font; the catalogues do not use the symbols.
- **Tokens.** `font.sans` starts with `'Source Sans 3'`, followed by the previous system
  stack as fallback. `font.numericVariant` is now `['lining-nums', 'tabular-nums']`
  (`--font-numeric: lining-nums tabular-nums`). Source Sans 3 already defaults to
  lining, tabular digits (all ten digits 472 units wide); the token pins them for
  fallbacks and Android. The diary row's literal `tabular-nums` now uses the token.
- **Base size.** The x-height is 0.478 em, versus Segoe UI 0.500 and Arial 0.519. At
  16/14 px the lowercase letters were 7.6/6.7 px, noticeably smaller than before on
  phones. `body` went from 16/24 to 17/24 and `bodySm` from 14/20 to 15/20, giving
  8.1/7.2 px x-heights, about what Segoe UI gave at 16/14 px. Line heights, caption,
  headings and the 16 px root size are unchanged. Over the catalogue text the font is
  11–13 % narrower than Segoe UI or Arial: 0.397/0.406 em per character (en/de), against
  0.441/0.451 for Segoe UI and 0.4465/0.457 for Arial. The larger body text therefore
  still needs less width than before.
- **Layout tests.** `fontsReady()` (`test/browser/support/ui.ts`) loads the Source Sans 3
  subsets for the page text, awaits `document.fonts.ready`, and fails if the font did not
  load. It runs before every measurement in header-regression (after sign-in and after
  setting the custom range), before the shell phone-banner measurement, and in
  `layoutFaults` (the en, de and en-XA reflow walks). The letter-spacing stress moved
  into `stressShellText()` / `SHELL_TEXT_STRESS`.
- **Calibration** was done once on Source Sans 3 with the final type scale, using Windows
  Chromium and a temporary probe (since removed). Banner heights in px:

  | Stress | Range   | en 390 | en 320 | de 390 | de 320 | en-XA 390 | en-XA 320 |
  | ------ | ------- | -----: | -----: | -----: | -----: | --------: | --------: |
  | 0.20em | default |    107 |    101 |    107 |    101 |       107 |       101 |
  | 0.20em | custom  |    107 |    101 |    107 |    101 |       107 |       101 |
  | 0.25em | custom  |    107 |    101 |    107 |    101 |       107 |       101 |
  | 0.30em | custom  |    107 |      — |    107 |      — |       127 |       115 |

  The first stress with less than 10 px of headroom under 120 px (above 110 px) was
  0.29em for en-XA custom at 390 px and 0.28em at 320 px. For de custom it was 0.36em; en
  stayed at or below 110 px up to 0.45em.
  - `base` is 0.15em → **0.20em**. The narrower font needs about 0.05em more spacing to
    reach the same widths as the old 0.15em on Arial-class metrics.
  - `wide` (390 px custom range) stays at **0.25em**. That is the strongest round value
    with at least 10 px of headroom everywhere: 107 px at 390 and 101 px at 320 in en, de
    and en-XA, so 13 and 19 px of headroom.
  - Every 120 px limit is unchanged.

- **Licence.** `THIRD_PARTY_NOTICES.md` (new, linked from the README) records the font,
  its embedded copyright (“© 2023 Adobe, with Reserved Font Name ‘Source’”), the package
  and shipped files, and the full OFL-1.1 text. The web image copies it next to the
  server (`infra/docker/Dockerfile`), because the image redistributes the font files.
- **Docs.** `docs/design-system.md` has a new "Font" section: the decision, delivery,
  subsets, how to add a subset, the size note, the test calibration, and Source Serif 4
  as a possible future report font (not added). Principle 5, the token table and the
  Android notes were updated. `docs/i18n/adding-a-language.md` gained a font-coverage
  step.
- Verification (2026-12-10, Windows, Docker Desktop, production build):
  - `pnpm build && pnpm check:bundle`: clean, 33 files and 22 markers checked. Exactly
    the five subset files were emitted to `.next/static/media`.
  - `pnpm test:integration` with
    `OWNHEALTH_BROWSER_GREP='header-regression|shell\.spec|accessibility\.spec|german\.spec'`
    passed bootstrap 18, PostgreSQL 67 and HTTP 120. All 37 browser tests passed:
    accessibility 17, german 4, header-regression 9, shell 7.
  - `pnpm check` passed: generation, lint, formatting, type checking, boundaries, 22
    root tests and 500 package/web unit tests (contracts 39, domain 162,
    design-tokens 107, i18n 38, web 154).
  - Not run: the full browser suite, `pnpm verify`, `pnpm test:compose` (including the
    Dockerfile `COPY` of the notices) and `pnpm test:restore`. There was no Linux run.

### PR #5 custom-range phone trigger follow-up

- At 390 px, after applying `2025-09-10` through `2026-09-09`, Windows Chromium with
  the existing 0.15em letter-spacing stress measured a 115 px banner in English, German
  and en-XA. Each date label used two 20 px lines in a 58 px trigger.
- Increasing the diagnostic spacing to 0.25em reproduced the reported 135 px en-XA
  banner locally: the date label wrapped to three lines (60 px), making the trigger
  78 px high. English and German stayed at 115 px. This is a local width-stress
  reproduction, not a Linux measurement.
- The range prefix was already visually hidden. Instead of hiding any more text or
  reducing readability, extend the compact trigger padding and gaps from the narrowest
  phones to all phone widths below 640 px. Font sizes and the minimum touch target
  are unchanged. No pseudo-locale-specific height exception is needed.
- After this change, the custom-range banner measured 107 px at 390 px in all three
  languages under both 0.15em and 0.25em spacing. At 320 px it remains 101 px and at
  1280 px it remains 64 px under the original stress.
- The existing regression test retains every 120 px assertion and now also checks the
  stronger stress at 390 px, including that the full visible date text remains in the
  accessible name located by its localised range prefix.
- Verification (2026-12-09, Windows, Node 26.14.0, Docker Desktop, production build):
  the complete header-regression, shell and accessibility specs passed (33 browser tests).
  The same filtered integration run passed bootstrap 18, PostgreSQL 67 and HTTP 120.
  This is not full browser verification or a Linux verification.
- `pnpm check` passed: generation, lint, formatting, type checking, boundaries, 22 root
  tests and 500 package/web unit tests.

### PR #5 sticky header and date-panel follow-up

- CI run 48202370549 recorded a 155 px phone banner in the shell assertion.
  The en-XA 320 px walk's pending Apply range click was intercepted 331 times by the
  bottom navigation. The German catalogue and cookie tests' overview-link clicks were
  intercepted 59 and 60 times respectively by the sticky top bar. The desktop failure
  screenshots show the bar filling the visible 720 px viewport; the trace did not record
  its exact total height. The en-XA trace did not record an exact banner height either.
- Move the account identity out of the sticky header: on desktop it wraps in normal flow,
  while on smaller screens it remains available to assistive technology. On phones the
  date range and zone chip share a row, with the zone name as the only shortened text.
  The narrowest phones visually hide the brand and use compact controls to keep the bar
  small without cutting off control labels.
- The date panel has a scrollable viewport limit, and document scroll padding reserves
  space for the sticky header and bottom navigation. Header regression tests exercise
  long synthetic account text, wide-text stress, a custom range and ordinary link clicks
  after scroll positioning at phone, 320 px and 1280 px in English, German and en-XA.
- Windows/Node 26.14.0, Chromium, long synthetic account and 0.15em shell letter spacing:

  | Viewport   | English before / after | German before / after |
  | ---------- | ---------------------- | --------------------- |
  | 390 × 844  | 155 / 115 px           | 155 / 115 px          |
  | 320 × 720  | 155 / 101 px           | 183 / 101 px          |
  | 1280 × 720 | 425 / 64 px            | 3905 / 64 px          |

  With the same stress en-XA measured 115, 101 and 64 px after the fix. The custom
  range in the regression test gave the same heights.

- Verification (2026-12-09, Windows, Docker Desktop, production build): the complete
  shell, accessibility, catalogue and German specs plus the header regression spec passed
  (40 browser tests). The same filtered integration run passed bootstrap 18, PostgreSQL
  67 and HTTP 120. It is not full browser verification.
- `pnpm check` passed: generation, lint, formatting, type checking, boundaries and unit tests.
- Updated stressed 320 px empty-dashboard screenshots are under
  `apps/web/screenshots/header-20261209/en-xa-stress-320/` (git-ignored):
  `top-bar.png` and `bottom-nav.png`.

### PR #5 German browser timeout investigation

- The two failed CI traces from run 48193420297 show the same cause: the German
  overview link "Blutdruck anzeigen" resolved and was visible, enabled and stable, but
  the sticky top bar intercepted its click point. Playwright attempted it 59 times
  until the 30-second test timeout; no click or tracker navigation completed.
- The recorded aborted requests had already ended before the click attempts; the only
  console messages in these page traces were warnings about the unrecognized
  `browsing-topics` Permissions-Policy feature.
- With the tests unchanged, Windows/Node 26.14.0, the production build and Chromium
  CDP CPU throttling at 4x, 20 repetitions of each test passed (40/40). Bootstrap 18,
  PostgreSQL 67 and HTTP 120 also passed. This did not reproduce the Linux failure.
- The proposed test-side geometry workaround was not implemented; the product layout
  and scroll-padding fix above addresses the obstruction without forcing clicks.

### PR #5 320 px reflow follow-up

- The en-XA reflow walk applies 0.15em of extra letter spacing to the top-bar context
  and bottom-nav labels at each state. Against the previous CSS, the 320 px walk failed
  on Windows with the chip/icon and a navigation label outside the viewport and
  document scrolling. It also checks that the icon does not shrink or leave the chip
  and that navigation labels stay inside their items.
- The range text wraps rather than being clipped, while the zone name remains the only
  truncation exemption. Navigation labels wrap within their items and the bar grows to
  fit them. The subsequent sticky-header fix keeps the range and zone on the same row.
- Verification (2026-12-09, Windows, Node 26.14.0, Docker Desktop, production build):
  - The stressed en-XA phone and 320 px walks passed, after an intermediate run exposed
    and led to fixes for a clipped date range and vertically overflowing labels.
  - The English and German 320 px axe/reflow walks passed in both themes (4 tests).
  - Each focused integration run also passed bootstrap 18, PostgreSQL 67 and HTTP 120.
    These focused runs are not full browser verification.
  - A Chromium probe using the actual CSS at a constrained chip width confirmed a full
    16 px icon inside the chip and an ellipsized, shortened long zone name.
  - `pnpm check` passed: all six fast checks, including 22 root tests and 500
    package/web unit tests.
  - Stressed 320 px empty-dashboard screenshots are under
    `apps/web/screenshots/ci-reflow-20261209/en-xa-stress-320/` (git-ignored):
    `top-bar.png` and `bottom-nav.png`.

### Milestone 2d checkpoint 2d.8: German review, language walks and final gates (ADR 0012)

Milestone 2d is finished: every web UI string is in the catalogues, and English and
German are shipped.

- German catalogue reviewed against `packages/i18n/glossary/de.md`, which was extended:
  - "du" only where the user is addressed;
  - otherwise neutral wording ("Bitte … eingeben", "Die Eingaben bleiben erhalten");
  - "Messwert" replaces "Messung";
  - "Eintrag/Einträge" counts scalar entries;
  - "Übersicht" names the dashboard;
  - "das bedeutet nicht, dass … leer ist" for failed loads;
  - one "Wird wiederholt…" for retries.
- The row actions read "Bearbeiten (Messwert …)" and "Löschen (Messwert …)". The
  visually hidden part is positioned, so Chromium inserted a space before it, and the
  accessible name was "Löschen : Messwert …". Parentheses read correctly with that
  space.
- Items open for review:
  - `common.decimalFormat` ("deiner Sprache");
  - the first person in `settings.conflict.apply`/`yours` next to "du";
  - `sexPreferNotToSay`;
  - literal numbers inside messages.
- Numeric input ignores leading and trailing whitespace (decimals, counts, durations,
  blood pressure and the Settings height fields). A space inside a number ("72 ,5",
  "1 0") is still rejected. Unit tests in `locale-decimal.test.ts`,
  `scalar-adapter.test.ts` and `diary-machine.test.ts` cover both.
- Bug fixed: Settings rewrote or deleted the locale cookie after every successful
  save. A default-language account that picked German on the login page therefore
  lost German after saving units or the zone. The cookie is now written only when the
  saved language choice changes (as ADR 0012 already said). New German browser test:
  "saving units or the zone keeps German picked on the login page of an English
  browser".
- Bug fixed at this checkpoint: in long languages the phone header could shrink the
  date range together with the zone name. The later sticky-header fix lets the range
  wrap while continuing to shorten only the zone name.
- Browser tests (Playwright runs with `OWNHEALTH_TEST_LOCALES=1` for `en-XA`):
  - The full state walk (`test/browser/support/walk.ts`) runs in English and German in
    both themes at desktop, phone and 320 px, with axe on every state. Expected texts
    come from the catalogue of the language under test (`support/i18n.ts`).
  - `en-XA` runs the walk at phone width and 320 px in the light theme. It checks
    reflow, no horizontal scroll and no truncated text. The zone name is exempt,
    because the shell design shortens it with an ellipsis.
  - `catalogues.spec.ts` renders the login page and the empty dashboard in every
    catalogue in `packages/i18n/catalogues`. A new language is covered without
    editing a test.
  - `language-screenshots.spec.ts` (only with `OWNHEALTH_SCREENSHOTS`) saves the walk
    as PNGs for manual review, not as pixel baselines:
    - German at desktop and phone in both themes;
    - `en-XA` at phone width and 320 px.

    Captured under `apps/web/screenshots/milestone-2d/languages/` (git-ignored): six
    runs of 81 pages.
- Observations for review in the `en-XA` screenshots, not failures:
  - at 320 px the zone chip shortens to its first characters;
  - "Add reading" wraps to two lines in the bottom navigation.
- Known intermittent: the forced-colours focus check at phone width (the Tracker
  select was not focused after Shift+Tab, Tab). It was seen once in 2d.7 and passed on
  rerun; tracked in [#19](https://github.com/fl0-at/own-health/issues/19). The German weight test race (a late wait after a reload) was fixed in the
  PR #5 follow-up below.
- Verification for 2d.8 (2026-12-08, Windows, Docker Desktop; run one after another
  with `OWNHEALTH_BROWSER_GREP`, `OWNHEALTH_BROWSER_REPEAT` and `OWNHEALTH_SCREENSHOTS`
  unset; no commit):
  - `pnpm check` passed: 22 root checks; unit tests: design tokens 107, contracts 39,
    domain 162, i18n 38, web 154.
  - `pnpm verify` passed:
    - the same checks and unit tests;
    - the build;
    - the bundle check (28 files, 22 markers);
    - no schema drift;
    - bootstrap 18, PostgreSQL 67, HTTP 120;
    - browser 105 passed and 11 skipped (screenshot captures without
      `OWNHEALTH_SCREENSHOTS`), with no retries needed, in 20.3 minutes.
  - `pnpm test:compose`: 51 of 51 checks passed. These include the German login page
    from the built image and the web container not enabling the test locales.
  - `pnpm test:restore`: the drill passed all 12 stages, including its intentional
    negative probes. No smoke or drill containers, volumes, networks or images were
    left behind.

### PR #5 browser timeout follow-up

- After the next CI run reached the 30-minute job limit, the verification job timeout
  was raised to 60 minutes and the SHA-pinned browser artifact upload changed to
  `always()`. Upload after cancellation is best-effort: a hard job timeout can still
  prevent a later step from running. CI also uses Playwright's GitHub reporter alongside
  the list reporter, so failure details are emitted as annotations when a test ends.
- Environment comparison for the three failures in that run:
  - Local Windows used Node 26.12.0 (ICU 78.3); CI used Ubuntu 24.04 and Node 24.22.3.
    Runtime/ICU differences and runner speed or scheduling could affect locale-dependent
    output or timing. The two 30.0-second failures match Playwright's default test
    timeout, but the log does not identify what was waiting.
  - The UI uses system fonts. Windows has Segoe UI and Arial; CI had Liberation and
    additional fonts installed by Playwright. Different font metrics and rendering could
    affect 320 px reflow, though the log does not establish that the 34.6-second failure
    was an overflow or identify its cause.
  - Both environments used Playwright 1.65.1 and Chromium/headless shell revision 1255,
    version 159.0.8154.6; the binaries were Windows and Linux builds, respectively.
    Thus no browser revision mismatch was found.
- A synthetic failing Playwright test confirmed that the CI configuration emits an
  annotation containing assertion details before a subsequent test runs. The three
  affected tests were not changed or rerun for this follow-up.
- `pnpm check` passed on Windows with Node 26.12.0: all six fast checks, including 22
  root tests and 500 package/web unit tests. The updated workflow has not yet run in CI.
- Audited the German weight test and its called helpers (`signInGerman`,
  `newIsolatedContext`, `applySettingsTimeZone`, the account helpers and console
  fixture). The only `waitForResponse`/`waitForRequest`/`waitForURL`/`waitForFunction`
  was `german.spec.ts:182` (before this change): it was registered **before** the
  reload at line 185, not after. No late-registered wait was found. The CI log only
  identifies the 120-second timeout and context cleanup, so the exact stalled
  operation cannot be established without the missing trace.
- Replaced that response-header event with an assertion that the German weight
  overview link is visible. The overview loads only after the diary has applied its
  tracker directory; receiving response headers alone does not establish that the
  chooser is ready.
- `OWNHEALTH_BROWSER_REPEAT` passes a positive safe integer to Playwright's
  `--repeat-each` through the integration runner. Like `OWNHEALTH_BROWSER_GREP`, a set
  value (including empty) prints a partial-verification warning and is refused by
  `pnpm verify`. Invalid repeat counts fail before any resources start.
- The earlier follow-up added a CI upload of `apps/web/test-results`, including retained
  Playwright traces, with seven-day retention and a release-labelled commit-SHA pin.
- Verification (2026-12-08, Windows, existing current production build):
  - `OWNHEALTH_BROWSER_GREP='German weight entry, strict decimal comma, settings and exact unit conversion$'`
    and `OWNHEALTH_BROWSER_REPEAT=20`, through `pnpm test:integration`: **20/20 browser
    repetitions passed**, no retries (2.5 minutes; individual tests 5.1–5.9 seconds).
    Bootstrap 18, PostgreSQL 67 and HTTP 120 also passed; throwaway resources were removed.
    An initial grep with a leading `^` selected no tests because Playwright matches
    the file-qualified title; that run failed and is not counted as verification.
  - `pnpm check` passed: lint, formatting, typecheck, boundaries, 22 root checks and
    unit suites (design tokens 107, contracts 39, domain 158, i18n 38, web 152).
  - Full browser, Compose and restore gates were not run for this follow-up.
    No commit was made.

### Milestone 2d checkpoints 6–7: diary, settings and error messages (ADR 0012)

- 2d.6: the diary reads from the catalogues: entry forms and the reconciliation
  details, the scalar and blood-pressure adapters, entry summaries, history and its
  rows, recent readings, the tracker-status and diary notices, validation and the
  bounds confirmations. `diary-messages.ts` is deleted.
  - Numeric inputs (weight and custom numeric trackers) parse with
    `parseLocalizedDecimal` and the language's decimal separator; edit forms prefill
    in the language's format; the API always receives the canonical dot. Every
    separator failure shows the generic `common.decimalFormat` message.
  - Numeric input with surrounding spaces was rejected here, like counts and
    durations; 2d.8 replaces this by trimming (see the 2d.8 entry).
- 2d.7: the Settings page reads from the catalogues: the units, language, time-zone
  and profile forms, the conflict panel, the clear and unusual-height confirmations,
  and the failure states. The profile height (cm, and inches) uses the same strict
  localised parsing and prefill; displayed heights use the exact decimal formatter.
  Invalid feet or inches now show a catalogue message instead of the domain's English
  `TypeError` text.
- API problems map to `errors.<code>` through one mapper (`problemKey`, `ui-message.ts`);
  a code the client does not know maps to `errors.unknown`. The raw-message fallbacks
  and `isSessionExpiredMessage` are removed; client state keeps message descriptors
  (key, values, session-expired flag) and components translate them when rendering.
  `server/i18n/problem-messages.test.ts` renders every `ProblemCode` in English and
  German without the server's text.
- Behaviour changes, all deliberate:
  - the blood-pressure summary in the edit conflict text now includes the pulse;
  - a failed initial Settings load shows the Settings load-failed message;
  - a Settings save failing with any other problem code shows that code's message
    (previously the generic request-failed text).
- The literal-text baseline is empty and deleted (`literal-ui-string-baseline.json`,
  `scripts/literal-ui-baseline.mjs`, `pnpm lint:literal-baseline`). The rule has no
  baseline option and is an error for every file ESLint lints (all `.ts`, `.tsx`,
  `.js` and `.mjs` files in the repository, tests included), with no exemptions.
- Browser tests fail on any console error, uncaught page error or hydration warning
  (`test/browser/support/fixtures.ts`, applied to every context a test opens). The
  allow-list has one entry: Chromium's "Failed to load resource" lines for the non-2xx
  and aborted requests that tests provoke on purpose.
- `german.spec.ts` adds a German weight flow: "72.5" is rejected with the German
  separator message and nothing is stored; "72,5" is stored as `72.5`; History is
  German and the edit form prefills "72,5"; Settings (German, axe) switches to lb
  (159,8 lb on the overview and in the entry hint) and back to kg (72,5) with the
  stored value unchanged; the profile height rejects "180.5" and stores "180,5" as
  `180.5`, prefilled as "180,5" after a reload.
- The non-blocking duplicate tracker-name warning (decision 8) moves to milestone 3:
  no web screen names or renames trackers yet.
- `htmlLimitedBots` is recorded in ADR 0012.
- Catalogue payload: every page serialises the complete catalogue of its language
  (464 keys). Minified JSON: English 27,676 bytes (8,496 gzip, 7,343 brotli), German
  31,786 bytes (9,536 gzip, 8,747 brotli).
- The console guard found one real bug, fixed: the Settings height prefill formatted
  the converted inches ("7.0") with the canonical-decimal formatter, which throws, so
  the page failed to render; inches now use the fixed-point formatter. Two tests were
  updated to the new design without weakening them: the lost-create retry asserts the
  catalogue text for `forbidden_origin` and that the server's text is absent; the
  profile-privacy test checks that `/history` does not serialise the `initialProfile`
  prop (with `/settings` as the positive control), because every page now carries the
  catalogue, including the profile messages.
- Verification (not the full gates): `pnpm check` passed (root 20, design tokens 107,
  contracts 39, domain 158, i18n 38, web 152); `pnpm build` passed;
  `pnpm test:integration` with `OWNHEALTH_BROWSER_GREP` unset passed: bootstrap 18,
  database 67, HTTP 120, browser 92 passed and 5 skipped. One earlier full run had an
  intermittent failure in the forced-colours focus check at phone width (the Tracker
  select was not focused after Shift+Tab, Tab); it passed when rerun alone and in the
  following full run.

### Milestone 2d checkpoints 4–5: shell, dashboard and built-in names (ADR 0012)

- 2d.4: the shell, navigation, skip link, theme select, login page and form, not-found
  page, date-range selector, `StatePanel` uses, `ConfirmDialog` texts (boundary,
  discard, delete), setup, settings-unavailable and expired-session states read from
  the catalogues. German uses du and neutral wording (glossary).
- 2d.5: the tracker overview and detail, the blood-pressure dashboard, KPI cards,
  charts, legends, tooltips, the accessible data tables and recent readings read from
  the catalogues. Hand-made plurals and string concatenation in these files are
  replaced by ICU messages; all date, number and duration formatting takes the
  explicit UI locale and the Settings time zone (`useFormatters`, `create-formatters.ts`).
  Values stay exact: decimals are formatted from strings with the locale separator.
- Built-in tracker names come from `trackers.<registry key>.name`. Migration
  `20261215000000_builtin_tracker_names` makes `trackers.name` nullable with a check
  that keeps it required for custom trackers, resets built-in trackers still named with
  their English default to `NULL` (version bumped), and provisions new blood-pressure
  trackers without a name. Contracts and OpenAPI return `name: null`; the UI resolves
  the display name with `trackerDisplayName`. No hard-coded built-in names remain.
- Migration review (`20261215000000_builtin_tracker_names`):
  - `CREATE OR REPLACE` keeps the function's signature, owner and grants.
  - The length check passes for `NULL`.
  - Mutation receipts hold no names, so a replay cannot restore an English name.
  - No index or uniqueness constraint depends on the name.
  - A rename to exactly the English default is indistinguishable and is reset (this is
    documented in the migration).
  - Fixed: the overflow guard was off by one (`version < 2147483646`). It is now
    `< 2147483647`, so a tracker at version 2147483646 is reset to 2147483647 and only
    a tracker already at the INTEGER maximum keeps its name. Both boundaries are tested
    in `schema.test.ts`.
  - Added: an HTTP test that a custom tracker with `name: null` is refused on create and
    on update and is left unchanged.
- The entry chooser, entry sheet titles, reading and entry rows, and the scalar form
  labels and bounds were extracted where they show tracker names, units or dates.
- Interim English at 2d.5 (extracted since, see 2d.6–2d.7): `DIARY_MESSAGES` and the kind-adapter
  messages, `entrySummary`, the history and recent-readings error messages, the rest
  of `history-view.tsx`, the entry-form reconciliation details, the scalar-form
  precision and weight hints, the tracker-status error and `diary-notice` messages,
  and the Settings page.
- Literal-text baseline at 2d.5: 145 texts in 5 files (was 387 in 33; empty and deleted at 2d.7). Every touched file went
  down; the remaining files are `entry-form.tsx` (50, was 54), `history-view.tsx`
  (20, was 21), `scalar-form.tsx` (5, was 12), `settings-page.tsx` (68) and
  `settings/page.tsx` (2).
- Playwright contexts are pinned to `en-US` (config and `newIsolatedContext`), so the
  existing tests keep asserting English. `test/browser/german.spec.ts` covers the German
  login page (with the mapped `invalid_credentials` error, axe and 320 px reflow) and
  the German shell, overview and blood-pressure dashboard (built-in name, decimal
  comma, KPI plurals, legend, data table, axe) and the German delete confirmation in
  History.
- Page titles are localised in `generateMetadata`; `next.config.ts` sets
  `htmlLimitedBots: /.*/` so the title is blocking metadata in `<head>` instead of
  being streamed into `<body>`, where axe saw it missing during a client range change.
- `formatLocalDateSpan` replaces U+2009 with a plain space: Node 26 (ICU 78.3) puts
  thin spaces around the range dash and Chromium does not, which caused a hydration
  text mismatch (React #418) on every page with the range. This predates 2d; it was
  found by the German browser test.
- Test changes: `pages.test.ts` checks rendered markup markers (`signed-in-email`,
  `current-password`) with positive controls instead of English strings, because
  every page now serialises the catalogue. `diary.spec.ts` expects the grouped count
  `1,001` and the localised table date `Oct 25, 2026` (was `1001` and `2026-10-25`).
- Verification (affected selection, not the full gates):
  `pnpm check` passed (root 23, design tokens 107, contracts 39, domain 158, i18n 38,
  web 128). `pnpm test:integration` with `OWNHEALTH_BROWSER_GREP` set to
  the german, dashboard, aggregation, diary, trackers, shell, auth, history,
  time-zones, settings and accessibility specs: bootstrap 18, database 67, HTTP 119,
  browser 90 passed, 1 skipped, 1 failed (the German History delete locator, a test
  fix); the German spec then passed alone (2 of 2). After the migration review,
  `pnpm check` passed again with the same counts, and the same selection was rerun after
  `pnpm build`: seeded upgrade verified, bootstrap 18, database 67, HTTP 120,
  browser 91 passed and 3 skipped (the opt-in screenshot captures), 0 failed.
  Full gates follow at 2d.8.

### Milestone 2d checkpoints 1–3: localisation foundation (ADR 0012)

Implemented without string extraction. Most UI text is still English literals.

- `packages/i18n` (platform-neutral) holds the English and German ICU catalogues
  (`catalogues/<tag>.json`) and the German glossary (du, neutral wording). The package
  provides:
  - validation, with a registry built only from the catalogue files;
  - `Accept-Language` parsing and negotiation;
  - the resolution chain;
  - the pseudo-locale `en-XA` and the plural test locale `ru-x-test`;
  - generated key types used by use-intl.
- Catalogue keys exist for the language controls, every problem code, the five built-in
  trackers and the units.
- At start-up, an invalid non-English catalogue is skipped and logged
  (`i18n.catalogue.skipped`). An invalid English catalogue stops the server
  (`i18n.catalogue.fatal`, `instrumentation.ts`).
  - The test locales are enabled only by `OWNHEALTH_TEST_LOCALES=1`.
  - Any other value, or the flag in the container image build, is refused by
    `next.config.ts` and again at start-up.
- `packages/domain` adds strict localised decimal parsing (only the language's decimal
  separator, no grouping) and exact localised display. It also adds `durationParts`,
  and `decimalPluralCategory` for exact plural selection. Forms do not use them yet
  (2d.5).
- Settings schema version 2 (migration `20261208000000_settings_locale`) adds `locale`
  and `localeSource` (`default`, `inferred`, `user`).
  - Sign-in infers the language once, while the source is `default`, in the same
    atomic update as the units.
  - `PATCH /api/v1/settings` with `schemaVersion: 2` accepts `changes.locale` (must have
    a catalogue, otherwise `400 unsupported_locale`) or `changes.localeSource: 'default'`
    for "browser language".
  - The OpenAPI document is regenerated.
- The locale is resolved per request: the account choice, then the `ownhealth-locale`
  cookie, then the inferred account language, then `Accept-Language`, then English. The
  root layout renders `<html lang dir="ltr">` and provides the messages and the Settings
  time zone to use-intl.
- The language controls:
  - The login page has a language picker below the sign-in card. It writes the
    cookie.
  - Settings ("Display and units") has a language field with its source hint. Saving
    writes or deletes the cookie and refreshes the page.
  - The login response sets the cookie when the account language was chosen by the
    user.
- Checks:
  - every key in every locale, with no extra or unused keys;
  - placeholder, selector and tag parity;
  - ICU syntax;
  - the exact CLDR plural categories per language, including `ru` and `pl`;
  - no shipped tag in source;
  - a catalogue-only language added from a temporary directory;
  - the plural test locale through use-intl, with counts 0, 1, 2, 5, 11, 21, 22, 25,
    111 and fractions;
  - ESLint `ownhealth/no-literal-ui-string`, with a shrinking per-file baseline
    (33 files, 387 texts);
  - a test that no Compose file or Dockerfile sets `OWNHEALTH_TEST_LOCALES`.
  - The Compose smoke suite renders the login page from the built image in German
    (`lang="de"`, "Sprache") and in English with the cookie.
- Docs:
  - [ADR 0012](adr/0012-localisation.md), with use-intl and the trigger for switching to
    next-intl;
  - amendments to ADRs 0009, 0011 and 0022;
  - SPEC §17.3, §17.4 and §17.7;
  - design-system copy guidelines;
  - [adding a language](i18n/adding-a-language.md).
- 2d.4–2d.8 are described above; milestone 2d is finished.
- Verification (2026-12-08, Windows, Node 26.12, Docker Desktop; no commit):
  - `pnpm check` passed. It ran lint, formatting, typecheck and boundaries, then 23 root
    `node --test` checks and 461 unit tests: 107 design tokens, 39 contracts,
    150 domain, 38 i18n and 127 web.
  - `pnpm build` passed without warnings. `pnpm check:bundle` passed (26 files, 22 markers).
  - `pnpm test:integration` passed:
    - the seeded upgrade with the new migration, a no-op redeploy and no drift;
    - 18 bootstrap, 64 PostgreSQL database and 119 HTTP tests;
    - 89 browser tests, with 5 screenshot captures skipped because no
      `OWNHEALTH_SCREENSHOTS` was set.
      The first run failed one database test: the list of applied migrations lacked the
      new migration. The list was updated.
  - Manual check: `next start` exits with code 1 on an invalid English catalogue
    (`i18n.catalogue.fatal`) and on `OWNHEALTH_TEST_LOCALES=2`.
  - `pnpm test:compose` (2026-12-08, `OWNHEALTH_BROWSER_GREP` unset): 51 of 51 checks
    passed. These include the German login page from the built image (`lang="de"`,
    "Sprache"), the device cookie overriding the browser language, and the web
    container not enabling the test locales.
  - `pnpm test:restore`, run after it: the restore drill passed all 12 stages,
    including its intentional negative probes. The runner reports no numerical test
    count. No Compose or restore-drill containers, volumes, networks or images were
    left behind.
  - Not run: `pnpm verify` with screenshots. No German browser flows or axe runs in
    German exist yet (2d.8).

### Milestone 2c checkpoint 5: time-zone semantics (ADR 0011 option B)

- The Settings time zone is the display and day-boundary zone for dashboards, charts,
  history, aggregates and date-range filters. It is loaded by the server layout, so
  there is no "Detecting…" state. The top-bar chip shows the settings zone and links
  to Settings; a plain-text note appears when the device zone differs.
- New entries take "now", the original zone and the offset from the device zone,
  labelled "Time in <zone> (this device)". Corrections to an existing entry are read
  and written in that entry's original zone, labelled explicitly. Rows show the
  original zone only when it differs from the settings zone. Changing the setting
  restarts history at page 1 and never rewrites stored data. API endpoints keep
  their explicit `timeZone` parameter.
- Settings gains one control: a native select grouped by region plus "Use this
  device's zone (X)". The saved value is always listed. The list is the server-side
  intersection of PostgreSQL `pg_timezone_names` and Node-supported zones; saves are
  validated in both and rejected with `invalid_time_zone` otherwise.
- Finding: Chromium and Node report legacy ICU aliases (for example
  `Asia/Calcutta`, `America/Buenos_Aires`) that the PostgreSQL 18 trixie image does
  not ship. Zone equality uses ICU-canonical comparison (`sameTimeZone`), and the
  device button selects the listed equivalent, so an alias-reporting device can
  still use its zone. Stored entries may keep the alias as their original zone.
- History refresh and tracker controls are disabled while no settings zone is
  available. The accessibility walk scrolls to the top before the phone Settings
  imperial-profile check, because the fixed phone navigation partly covered the
  device button there (axe target-size).
- Domain tests cover day boundaries and DST in both directions with differing
  device and settings zones. The browser fixture gains `settingsTimeZone`, which
  defaults to the device zone. New browser tests cover a New York device with Vienna
  settings (including a DST day), history paging across a settings change, a
  correction in the original zone, labels, and an alias-reporting device.
- Final gates ran consecutively with `OWNHEALTH_BROWSER_GREP` unset and
  `OWNHEALTH_SCREENSHOTS=milestone-2c-5`. All passed:
  - `pnpm verify`: generation, lint, formatting, workspace typecheck, boundaries,
    production build and client-bundle scan; 368 unit tests (2 runner guards,
    107 design tokens, 38 contracts, 114 domain, 107 web), 18 bootstrap,
    64 PostgreSQL database, 118 HTTP and 92 browser tests. No skipped tests.
  - `pnpm test:compose`: 48/48 checks passed.
  - `pnpm test:restore`: passed the encrypted restore drill, including its
    intentional negative probes. The runner does not report a numerical test count.
  - Production screenshots: 20 checkpoint-specific time-zone PNGs (dashboard,
    history, entry sheet, edit correction and Settings; desktop and phone, both
    themes) in `apps/web/screenshots/milestone-2c-5`; 218 PNGs including the
    baseline captures.
  - Scoped Docker checks found no remaining containers, volumes, networks or
    images from these runners. No commit was made.

  The first focused browser run had 7 failures. They exposed the alias/PostgreSQL
  mismatch, a stale Settings assertion, seeding after client load, a hung request
  wait, enabled history controls without settings and the obscured phone target.
  The first full verify failed only in the screenshot test, which expected the
  closed entry sheet to unmount. The fixes are above; no assertion was weakened.
  This STATUS entry and the implementation plan were edited after the gates
  (documentation only).

### Milestone 2c checkpoint 4: Settings UI

- Server-loaded `/settings`, sidebar/rail entry and screen-reader-labelled phone
  top-bar gear; phone bottom navigation is unchanged.
- Layout-fed settings provider, immediately updated after saves; profile is loaded
  only on `/settings`. Two independently versioned forms for display units and
  optional height/sex. Browser detection previews explicit-region inference and
  requires saving; the page identifies default, detected or user-chosen units.
- Linked height errors and focused summary, live Saved/Unsaved changes status,
  clear/unusual-height confirmations, comparison conflict panel with use-current
  and changed-fields-only apply-on-top, explicit retry/expired/load/save failures.
  Typed values are retained on failure; lost responses reconcile against current
  values. Unchanged height is never rewritten from its rounded imperial display.
- Built-in weight displays lb at one decimal, exact half-to-even arithmetic,
  across overview/detail cards, chart/axis/legend/table, history and entry summaries.
  Rational means convert before rounding; underlying kg is unchanged. Custom kg
  trackers are unaffected. Weight input remains kg with a live lb equivalent.
- Leaving with unsaved edits has no warning or persistent draft. No time-zone
  control or changed time semantics: those remain checkpoint 5. Android, pounds
  input, localization, sync, reports and exports remain deferred.
- Final gates ran consecutively with `OWNHEALTH_BROWSER_GREP` unset and
  `OWNHEALTH_SCREENSHOTS=milestone-2c-4`. All passed:
  - `pnpm verify`: generation, lint, formatting, workspace typecheck, boundaries,
    production build and client-bundle scan; 349 unit tests (2 runner guards,
    107 design tokens, 38 contracts, 98 domain, 104 web), 18 bootstrap,
    64 PostgreSQL database, 117 HTTP and 87 browser tests. No skipped tests.
    The accessibility walk covers both themes, 320 px reflow, forced colours,
    reduced motion and keyboard navigation.
  - `pnpm test:compose`: 48/48 checks passed.
  - `pnpm test:restore`: passed the encrypted restore drill, including its
    intentional negative probes. The runner does not report a numerical test count.
  - Production screenshots: 90 checkpoint-specific PNGs (66 Settings states and
    24 weight views) in `apps/web/screenshots/milestone-2c-4`; 288 PNGs including
    the existing baseline captures. Every image is newer than the final production
    build. Manually reviewed fresh desktop dark Settings, phone light profile
    conflict, desktop light lb chart/table and phone dark lb/custom-kg history.
  - Scoped Docker checks found no remaining containers, volumes, networks or
    uniquely tagged images from these final runners. No commit was made.

  The first focused browser run passed 13/15; its browser-region expectation and
  axis-label selector were corrected. The first full run passed 80/84 browser
  cases and exposed undersized desktop radio targets, a hidden-page text selector
  and wrongly nested test declarations. Radio targets were enlarged and tests
  corrected without weakening their assertions. Subsequent focused runs exposed
  a stale API-seeded tracker directory in the fixture and duplicate React keys in
  the new draft-reset logic. The directory is reloaded after seeding; distinct
  form keys fix the real duplicate-form bug. Desktop axe in both themes passed,
  the full kg/lb weight flow passed, and both keyboard/navigation-discard cases
  passed on the corrected production build. The final unfiltered gates above
  passed after these fixes.

### Workspace

- pnpm workspace with `apps/web`, `packages/contracts`, `packages/domain`,
  `packages/database`; exact dependency versions in one catalog; committed lockfile.
- Strict TypeScript, ESLint (type-aware, plus project rules), Prettier, Vitest.
- Boundary enforcement: `server-only` modules, lint restrictions, a dependency-graph check
  and a client-bundle scan.

### Database

- Prisma 7 schema and committed migrations: authentication tables
  (`users`, `auth_accounts`, `browser_sessions`, `auth_verifications`) and the diary tables
  `trackers` and `entries` with typed value columns, ownership foreign keys and CHECK
  constraints.
- Four database roles: superuser, migration role, least-privilege runtime role and read-only
  backup role. Existing volumes have a repeatable, transactional superuser SQL upgrade
  for the backup role, existing-object grants and migration-role default privileges.
- Milestone 2a extends the typed diary tables with scrubbed tombstones and minimal mutation
  receipts. The seeded upgrade and encrypted restore drill are verified below.

### Application

- Administrative CLI `admin create-user`: the only way to create the (single) account;
  `admin reset-password` and `admin revoke-sessions` provide account recovery. Resetting the
  password also revokes all browser sessions.
- `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/session`.
- `GET /api/v1/health/live`, `GET /api/v1/health/ready`.
- Login page and authenticated blood-pressure entry/history UI with server-side tracker
  provisioning, edit/delete, validation and retry handling. The dashboard provides
  timezone-aware date filters, exact summaries, charts and an accessible data table.
- BP value-only edits preserve the stored instant and original timezone/offset; an explicit
  measurement-time correction resolves the entered time in the identified browser timezone.
  Create-identifier conflicts can be reconciled in the form without automatically creating
  another reading. BP and pulse chart axes span the full selected local-date range. The BP
  chart connects paired systolic and diastolic markers with vertical bars, including in
  daily-average mode; pulse remains separate.
- Opaque server-side sessions, Argon2id passwords, Origin checks, sign-in rate limiting,
  nonce-based Content Security Policy, security headers, allow-listed logging.
- OpenAPI 3.1 document generated from the contracts for implemented auth, health, generic
  tracker and entry, overview and tracker dashboard endpoints. The unused legacy BP route
  is retired in checkpoint 4.
- The root dashboard batches summary cards for all active trackers. Tracker detail pages
  reuse the BP dashboard or show exact scalar KPIs and an accessible table from one
  snapshot response. Scalar charts are implemented in checkpoint 4.
- Playwright browser-test foundation for login/logout, expired and revoked sessions,
  protected-route access, post-logout browser history and isolation between contexts.
- Narrow-screen layout, keyboard focus visibility, semantic quick-range controls and the
  accessible chart data table are covered in Chromium.
- The root-layout comment documents the streamed-redirect behavior from ADR 0004; auth
  behavior is unchanged.

### Web UI redesign

Visual and information-architecture change only: BP behaviour, API, schema and validation
are unchanged. `docs/design-system.md` documents tokens, themes, contrast, components with
their Android mirror, layout, chart conventions and accessibility rules.

- `packages/design-tokens`: platform-neutral colours (dark and light), spacing, radii, type
  scale and elevation, emitted as CSS custom properties for the web. Dark-first, follows
  `prefers-color-scheme`; a per-device `ownhealth-theme` cookie stores only an explicit
  choice and is server-rendered without a flash of the wrong theme (ADR 0009).
- App shell: sidebar on wide screens, bottom navigation on phones (Dashboard, History), a
  top bar with the date-range selector, display time zone and Add reading.
- One active date range and display time zone live in `DisplayProvider`
  (`components/shell/display-provider.tsx`), a client context in the authenticated layout.
  The dashboard, both charts, the recent-readings card and `/history` all read it. It
  survives client-side navigation, resets to the last 30 days on a full reload and is never
  persisted.
- Dashboard (CSS Modules): KPI row (latest reading with pulse and time; period mean with
  sample counts; readings count; days logged out of days in range) with `aria-hidden`
  sparklines that have a text equivalent and show missing days as gaps; separate BP and
  pulse chart cards whose series differ by marker shape (filled triangle, hollow circle,
  filled diamond) and mean-line dash pattern as well as colour, with a text legend; the full
  selected-range axis, no connecting lines, raw-versus-daily labelling, no mean line for a
  single value and an explicit no-pulse state; the accessible data table; a read-only
  recent-readings card linking to `/history`. A failed load shows an error with Retry and
  never zero figures.
- History and states: rows use `ReadingRow` with Edit and Delete actions of at least 44 px,
  stacked under the reading on phones, whose accessible names include the values, date and
  time. All confirmations use `ConfirmDialog` (`components/ui/confirm-dialog.tsx`), a native
  modal `<dialog role="alertdialog">`: the safe choice has initial focus, Escape cancels,
  focus returns to the opener, and the confirming button names the action. It replaces both
  former `window.confirm` calls (delete, storage-boundary value) and adds a discard
  confirmation before an Edit or Cancel edit would drop unsaved form values. `StatePanel`
  (`components/ui/state-panel.tsx`) renders the history loading, empty-in-range, error with
  Retry, expired-session and tracker-setup-failure states; error panels say that a failure
  is not an empty diary. In the entry sheet the action bar stays visible while fields scroll,
  so Save is reachable in a short viewport.
- Consistent states: the dashboard error and the recent-readings error are `StatePanel`s
  with Retry, and on an expired session every error panel (dashboard, recent readings,
  history) links to sign in. The recent-readings card keeps rows it already shows when a
  later page fails. The tracker setup-failure panel renders only where it is visible (the
  page, or the open sheet), never as a hidden duplicate.
- Accessibility: nothing animates under `prefers-reduced-motion: reduce`; under
  `forced-colors: active` focus rings use `Highlight`, the current navigation item keeps a
  border and underline, and chart markers stay distinct by shape and fill (series colours,
  shadows and tinted fills are dropped by design); every page and state reflows at 320 px.
- Global CSS is split into `src/app/styles/{base,shell,forms,tables}.css`, imported by
  `globals.css`; dead classes were removed. Component styles are CSS Modules.
- ESLint forbids `alert`, `confirm` and `prompt` (global and via `window`, `globalThis`,
  `self`) in the web app.

### Deployment

- Docker Compose: PostgreSQL 18, one-shot migration job, Next.js standalone server, Caddy
  with a private CA. Loopback-only entry point, internal backend network, non-root
  containers. A read-only backup profile writes age-encrypted custom-format archives; a
  separate restore profile refuses non-empty targets and omits browser-session data.

### Documentation and CI

- README, licence, security policy, contribution guide, BP diary guide, design-system guide, ADRs, threat model, implementation plan, operator guides
  (first run, local HTTPS, database roles and migrations, backup and recovery), `.env.example`,
  agent instructions.
- GitHub Actions workflow definition (`.github/workflows/ci.yml`) includes a disposable
  encrypted backup/restore drill. Its historical roles script is a committed, SHA-256-pinned
  fixture, so the drill does not require git history. CI cancels superseded pull-request
  runs, not main-branch runs.

## Verified

`pnpm verify` excludes both `test:compose` and `test:restore`; those deployment checks
must be run separately.

Housekeeping: `pnpm check` mirrors the six fast CI steps, with a Node test guarding
their presence and order. The delivery plan now places localisation before trackers;
the outstanding follow-ups are listed below. On 2026-12-07 `pnpm check` passed:
generation, lint, formatting, types, boundaries and 371 unit tests (4 Node, 107 design
tokens, 39 contracts, 114 domain and 107 web). The first attempt stopped at two lint
errors in the new test; they were corrected before the passing run. The three final
gates were not run for this housekeeping change.

Fixture-based restore drill on 2026-12-06 (Windows, Docker Desktop Linux amd64):
`pnpm test:restore` passed. The fixture matched the original git blob byte for byte;
an altered copy was rejected by the SHA-256 check before Docker startup. Lint,
formatting of changed files and package boundaries passed.
GitHub Actions run 47678673449 on commit `6a031b8` passed both the verification
and deployment jobs, including the encrypted restore drill in a shallow checkout.

Existing-volume corrective checks on 2026-11-26 (Windows, Docker Desktop/Linux amd64):

- `pnpm verify` passed after removing generated Prisma Client, Next.js build output,
  TypeScript build information and browser-test output: 127 unit, 18 bootstrap,
  55 database, 77 HTTP and 15 Chromium tests, plus generation, lint, formatting,
  type checks, boundaries, production build and client-bundle checks.
- `pnpm test:restore` passed with the historical roles script from `c43b356`: absent/empty
  upgrade passwords failed without role changes, the SQL upgrade succeeded twice,
  existing tables were backed up, writes/DDL were denied, and a later real Prisma
  migration's table and sequence remained readable but not writable. Its data survived
  a second encrypted backup and restore into a fresh-install target.
- The first drill attempts exposed PostgreSQL 18 ignoring an exit-code argument to
  `\quit`. The upgrade now raises an explicit SQL exception for missing/empty passwords;
  the full drill was rerun successfully.
- `pnpm test:compose` passed all 48 checks against an isolated fresh installation.
- Resource audits found no `ownhealth-restore-drill-*`, `ownhealth-it-*` or
  `ownhealth-smoke-*` containers, volumes, networks or tagged images. Operator container
  IDs, states/start-stop timestamps, volumes, OwnHealth networks and image tags were
  unchanged; its stopped stack was never started. In the final clean rerun of all three
  commands, `docker ps -a`, `volume ls`, `network ls`, `image ls` and `compose ls`
  snapshots taken before and after were identical. No commit, push or deployment was
  performed.

Prior baseline (2026-11-25, before recovery changes): `pnpm verify` passed from generation
through build, bundle checks and integration: 127 unit, 13 bootstrap, 52 database, 77 HTTP
and 15 Chromium tests passed. The keyboard regression also passed three repeated runs.
`pnpm test:compose` passed 44 checks. A temporary Compose override used unique image tags;
the temporary stack and tags were removed, and the existing deployment was left unchanged.

Recovery delivery checks run on 2026-11-25: lint, typecheck, 127 unit tests, production build,
client-bundle scan, package-boundary check, Bash syntax checks for both container scripts,
and Compose configuration validation for both overlays passed.

Corrective verification on Docker Desktop (Linux amd64), Windows, Node 26.12.0 and pnpm
12.23.0 on 2026-11-25:

- `pnpm test:restore` completed the entire two-project drill, including encrypted backup,
  missing/wrong-key and corrupt-archive rejection, non-empty-target refusal, restore,
  migration no-op, old-session rejection, API/dashboard/database equivalence, exact
  decimal/DST preservation, runtime-role checks and a backup of the restored deployment.
- `pnpm test:integration` passed: 18 bootstrap, 55 database, 77 HTTP and 15 Chromium tests.
  Bootstrap cases now set up their own credentials and session state; migration-time
  account/session counts are captured before any fixture cleanup. The suites also passed
  with shuffled Vitest execution (`--sequence.shuffle --sequence.seed=327197`).
- `pnpm test:compose` passed all 48 checks (the existing 44 plus isolated stack/image
  cleanup checks). It now uses randomized image tags rather than operator deployment tags.
- `pnpm verify` passed generation, lint, formatting, type checks, boundaries, all 127 unit
  tests, production build, client-bundle scan and the complete integration suites.
- A local fault-injection harness exercised the actual restore-drill source with a failed
  Docker build and failed image cleanup: stderr retained the original error and exit code,
  redacted generated passwords/database URL credentials, and appended the cleanup failure.
  It also checked age output containing comments and rejected a genuinely published
  database port while accepting an exposed-only container port.
- Docker resource audits found no leftover drill, integration or smoke containers, volumes
  or networks after verification. Operator container IDs, states/timestamps, volumes,
  networks and web/tools/Caddy image tags were unchanged. The operator stack was already
  stopped at the initial inspection; verification did not start or stop it.

The initial backup tooling build failed because Docker cannot expand `COPY --from`
variables. An architecture-selected `FROM` stage fixes this without changing pinned tools.
Further drill failures were harness defects: image overrides were overwritten by later
overlays, backup/restore services were not profile-gated in generated overrides, age
identity comments were mistaken for the key, exposed ports were mistaken for published
ports, and DELETE JSON lacked `Content-Length`. No authentication product-code change
was needed. Revocation has no user/all-users scope options in v1; tests verify unsupported
scope arguments fail without invalidating an active session.

All of the following were run on 2026-11-24 on Windows with Node.js 26.12.0, pnpm 12.23.0
and Docker 29.9 (Compose 5.7). Container images use Node.js 24.22.3, so everything in the
"Deployment" rows ran on Node 24.

| What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | How                                                                                  | Result                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------- |
| Clean install from the lockfile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `pnpm install --frozen-lockfile`                                                     | passed                     |
| Lint, formatting, types, package boundaries                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `pnpm lint`, `format:check`, `typecheck`, `check:boundaries`                         | passed                     |
| Unit tests: domain (63), contracts (26), web (37)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm test:unit`                                                                     | 126 passed                 |
| Unit tests and type check on the target runtime (Node.js 24.22.3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | the same commands inside the tools image                                             | 101 passed, types clean    |
| Production build without any secret in the environment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pnpm build`                                                                         | passed, all routes dynamic |
| No server code or secret values in client bundles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm check:bundle` after a build with sentinel secrets                              | passed                     |
| A client component importing server code breaks the build; lint rejects `use cache`, web storage and server imports                                                                                                                                                                                                                                                                                                                                                                                                                                    | temporary negative tests, reverted                                                   | failed as intended         |
| Migration on an empty PostgreSQL 18.7 with the migration role; second run is a no-op; no drift against `schema.prisma`                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pnpm test:integration` (runner steps)                                               | passed                     |
| No account after migration; default-looking credentials rejected; CLI rejects weak, empty and argument passwords; creates an Argon2id hash; refuses a second account                                                                                                                                                                                                                                                                                                                                                                                   | bootstrap suite                                                                      | 13 passed                  |
| Runtime role cannot run DDL or touch the migration history; ownership foreign keys; value-shape and range constraints; decimal and timestamp fidelity; enum parity with `packages/domain`                                                                                                                                                                                                                                                                                                                                                              | database suite                                                                       | 52 passed                  |
| Login success and failure, cookie attributes, no token in bodies, session lookup, forged/tampered/expired/revoked sessions, logout, rate limiting, no registration route                                                                                                                                                                                                                                                                                                                                                                               | HTTP suite: `auth.test.ts`                                                           | passed                     |
| Origin and Fetch-Metadata checks on login and logout; body type, size and shape checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | HTTP suite: `origin.test.ts`                                                         | passed                     |
| Unauthenticated redirects, no protected content for invalid cookies, CSP nonce per request, security headers, no third-party URLs, cache headers                                                                                                                                                                                                                                                                                                                                                                                                       | HTTP suite: `pages.test.ts`                                                          | passed                     |
| Two owners, interleaved concurrent requests (JSON, HTML, client-navigation payloads): no cross-session content, nothing cacheable                                                                                                                                                                                                                                                                                                                                                                                                                      | HTTP suite: `isolation.test.ts`                                                      | passed                     |
| Health endpoints disclose only a status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | HTTP suite: `health.test.ts`                                                         | passed                     |
| BP tracker/entry/dashboard API: concurrent initialization, UTC/original-zone fidelity, create replay/conflict, validation, ownership, edits/deletes, local-date filters, pagination, DST boundaries, exact summaries and the 1,000/1,001-point chart threshold                                                                                                                                                                                                                                                                                         | HTTP suite: `diary.test.ts`                                                          | 9 passed                   |
| HTTP suite total                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pnpm test:integration`                                                              | 74 passed                  |
| Pre-redesign baseline, superseded by the UI redesign checkpoints below (which run the browser tests against the production build behind a local TLS forwarder): real Chromium login/logout, protected-route navigation, expired/revoked sessions, browser back, context isolation, BP validation/CRUD, preserved input after session expiry, dashboard refresh and local date filter, keyboard focus and a 320px-wide dashboard/data table                                                                                                             | Playwright against direct `next dev` over loopback HTTP and the throwaway PostgreSQL | 9 passed                   |
| Server log of the test run contains no password, secret, cookie, database URL or e-mail                                                                                                                                                                                                                                                                                                                                                                                                                                                                | integration teardown                                                                 | passed                     |
| Image builds; startup order; only the proxy publishes a port, on loopback; internal network; HTTPS verified against the exported private CA and refused without it; interactive account creation with a hidden prompt; sign-in, isolation and Origin check through Caddy; non-root containers; no outbound route from the web container; no migration credential or tooling in the web image; readiness follows the database; restart keeps the account and sessions; client-address headers cannot bypass rate limiting; no secrets in container logs | `pnpm test:compose`                                                                  | 44 of 44 checks passed     |
| Development mode (`next dev`, plain HTTP on loopback): sign-in, redirects, Origin check                                                                                                                                                                                                                                                                                                                                                                                                                                                                | manual probe                                                                         | passed                     |

### UI redesign, checkpoint 2 (2026-11-29, same host)

`pnpm verify`: lint, formatting, types, boundaries; unit tests 240 passed (design tokens 105,
domain 66, contracts 26, web 43); build and bundle check passed; bootstrap 18, database 55
and HTTP 88 passed. Browser: 34 passed in Chromium against the production build
(`next start`) behind a local TLS forwarder, including the theme cookie attributes,
dashboard KPI definitions, chart marker shapes and dash patterns, single-reading and
no-pulse states, the shared range between dashboard and history, a failed load with retry,
and `@axe-core/playwright` scans (desktop and phone, dark and light) with no violations.
`pnpm test:compose` and `pnpm test:restore` were not re-run at this checkpoint.

### UI redesign, checkpoint 3 (2026-11-29, same host)

`pnpm test:compose` on the committed checkpoint-2 state: 48 of 48 checks passed. `pnpm verify`
(with `OWNHEALTH_SCREENSHOTS=checkpoint-3`): lint, formatting, types, boundaries; unit tests
242 passed (design tokens 107, domain 66, contracts 26, web 43); build and bundle check
passed; bootstrap 18, database 55 and HTTP 88 passed. Browser: 47 of 47 passed against the
production build, nothing skipped (without the screenshot variable the two capture tests
are skipped: 45 passed). New coverage: history row action names with date and time and
44 px targets on desktop and phone; keyboard operation of the delete confirmation (initial
focus on the safe choice, Escape, focus return, focus after deletion); the storage-boundary
and discard-draft dialogs; history error with Retry and expired session, never shown as
empty; tracker setup failure with Retry setup; the entry sheet at 390×420; and axe scans of
history, the open sheet, the three confirmation dialogs and the history error state
(desktop and phone, dark and light) with no violations. `pnpm test:restore` was not re-run.

### UI redesign, checkpoint 4 (2026-11-29, same host)

`pnpm verify` (with `OWNHEALTH_SCREENSHOTS=checkpoint-4`): lint, formatting, types,
boundaries; unit tests 242 passed (design tokens 107, domain 66, contracts 26, web 43);
build and bundle check passed; bootstrap 18, database 55 and HTTP 88 passed. Browser: 57 of
57 passed against the production build, nothing skipped (55 without the screenshot
variable). New coverage in `test/browser/accessibility.spec.ts` walks every page and state
(sign in and its failure, not found, tracker setup failure in page and sheet, empty and
filled dashboard, no pulse, entry sheet, the three confirmation dialogs, edit sheet, date
range panel, uncertain save, dashboard, recent-readings and history load failures, expired
sessions on dashboard and history) and checks it for axe violations (desktop and phone,
dark and light) and for horizontal overflow at 320 px: none found. It also checks that
nothing animates under reduced motion (sheet, dialog, range panel, loading placeholders)
and that focus rings, the current navigation item and chart marker shapes and mean-line
dashes stay distinguishable under forced colours (desktop and phone). An ESLint probe
confirmed that `alert`, `prompt`, `window.confirm` and `globalThis.confirm` are rejected.
`pnpm test:compose`: 48 of 48 checks passed. `pnpm test:restore`: the restore drill passed.

### UI redesign, review fixes (2026-11-29, same host)

`pnpm verify`: lint, formatting, types, boundaries; unit tests 255 passed (design tokens
107, domain 66, contracts 26, web 56); build and bundle check passed; bootstrap 18, database
55 and HTTP 88 passed. Browser: 56 passed against the production build, 2 screenshot tests
skipped (no screenshot variable). `pnpm test:compose`: 48 of 48 checks passed.
`pnpm test:restore`: the restore drill passed. Afterwards no `ownhealth-it-*`,
`ownhealth-smoke-*` or restore-drill containers, volumes, networks or images remained, and
the operator's `ownhealth` project was unchanged.

New coverage and results:

- `src/eslint-rules.test.ts` lints probe snippets. `localStorage`, `sessionStorage` and
  `indexedDB` are rejected bare and through `window`, `globalThis` and `self`, whether as a
  property, a computed key, a dynamic key or by destructuring. `self.confirm` is rejected
  too. With the previous configuration 9 of the 12 cases failed, `window.indexedDB` among them.
- `pnpm test:integration` refuses to run against a production build older than its
  sources and says so (observed). It removes its throwaway Compose project on SIGINT and
  SIGTERM, and it fails if anything labelled with that project remains. A real Ctrl+C
  (console control event) was sent twice, during the browser tests and during
  `compose up --wait`. Both times the runner exited with 130, removed the container and
  network, and left no `ownhealth-it-*` resources and no Node processes behind.
- The 320 px reflow check no longer exempts content inside clipping ancestors. It reported
  only the e-mail inside the visually hidden `.account-identity` (clipped to its 1 px box,
  which is still checked). That one is now an explicit, explained entry beside the data
  table in `INTENTIONAL_OVERFLOW`.
- Moving between the dashboard and history, and changing the range on either, sends each
  API request once and only for the current range (`test/browser/dashboard.spec.ts`).
  Dashboard to history sends nothing. A range change on history sends one entries request.
  Back on the dashboard, one dashboard request follows for that range. A range change on
  the dashboard sends one dashboard request and one entries request.
- A unit test counts days logged per Europe/Vienna calendar day across both 2026 DST
  changes (23 h and 25 h days, the repeated hour) and places the daily averages at the
  local day starts.

## Not verified

| What                                              | Why                                                                                                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backup tooling on Linux arm64                     | The Docker-backed corrective runs exercised Linux amd64 only.                                                                                                            |
| Lint and the integration suites on Node 24        | Run locally on Node 26.12 only. On Node 24, unit tests and the type check ran in the tools image, and the build and the deployment ran in the container images.          |
| Browser tests through deployed Caddy              | Playwright targets the production build (`next start`) behind a local TLS forwarder, not Caddy. Caddy is tested separately by the Compose smoke suite, not by a browser. |
| Trusting the private CA in an OS or browser store | Described in the guide; tests pass the CA explicitly instead.                                                                                                            |
| Linux and macOS hosts                             | Only Docker Desktop on Windows was used.                                                                                                                                 |
| Argon2id cost on the deployment host              | Parameters are fixed; no benchmark was run.                                                                                                                              |
| Concurrent runs of `admin create-user`            | The single-account check is not atomic.                                                                                                                                  |
| Dependabot and `allowBuilds`                      | No Dependabot update so far added a package with an install script.                                                                                                      |

## Planned

The order follows SPEC §17.1 and `docs/implementation-plan.md`. See the milestone
entries below for implemented work, verification and outstanding checkpoints.

1. **Review fixes:** close any remaining findings; observe a real CI run, add the update
   and rollback guide (SPEC §12), and add `jsx-a11y` linting when compatible with the
   pinned ESLint version.
2. **Multi-tracker preparation:** complete. The generic typed/versioned entry model and
   shared mutation core (2a), UI generalisation (2b), settings and optional profile (2c),
   the German localisation foundation (2d) and the UI rework (2e) are implemented.
3. **Trackers (next):** implement cigarettes, weight, mood, coffee and custom trackers, including
   tracker management and shared aggregation.
4. **Android, synchronisation, reports/exports, hardening and release:** deliver the
   Android offline app, then synchronisation/enrolment, then PDF/CSV/JSON, then hardening
   and release readiness. Public deployment remains blocked pending required MFA/passkey
   security work.
5. **Lab reports (post-v1):** local isolated OCR and confirmed lab-report storage.
6. **Built-in sleep and Health Connect import (post-v1, Android):** until this step,
   sleep is available as a custom duration tracker.

### Milestone 2c checkpoints 1–3

The approved settings and profile design is recorded in ADR 0011; localisation
is ordered before milestone 3. Owner-scoped, separately versioned settings and
optional profile records, database constraints and privileges, provisioning,
upgrade and backup/restore coverage are implemented. GET and PATCH endpoints
use strict contracts and optimistic versions; region inference and exact unit
conversions are shared domain functions. Profile export and per-report consent
remain milestone 4c obligations.

Inference runs at sign-in from `Accept-Language`, not on page load, so sessions
that were already signed in when this shipped infer only at their next sign-in.
It writes, and marks the source inferred, only when the language list contains a
valid tag with an explicit region subtag and the source is still default; a list
of bare languages (for example `en, de`), `*` or no header writes nothing and
leaves the source default. Inference is best-effort: a failed write never fails
or changes the sign-in response and is logged as `settings.inference.failed`
with only the error class name. Browser or proxy language reduction can affect
the result. Settings UI and the display/capture time-zone split remain separate
checkpoints 4 and 5; checkpoint 5 starts with DST unit tests. No UI, navigation
or time-zone behavior has changed in this pass.

Mutation receipt digests now use HMAC-SHA256 with a separate environment key.
Legacy receipt digests are scrubbed; their retries, and retries after a key
change, fail closed and need reconciliation. Backups taken before the HMAC
migration keep the old unkeyed SHA-256 digests (as does PostgreSQL storage
history until it is overwritten); the scrub cannot reach them, so those archives
must stay protected or be destroyed per the retention policy. The key must be
generated and kept separately from database backups as described in the
operations guides.

Original checkpoint 1–3 pass: the encrypted restore drill passed, including settings/profile and upgrade
coverage. `pnpm test:compose` passed 48 of 48 checks, including the key log-leak
check. Full `pnpm verify` passed: 344 unit, 18 bootstrap, 64 database and 112 HTTP
tests, plus 65 Chromium tests with four opt-in screenshot tests skipped. An
earlier full verification attempt encountered a Playwright trace-artifact
collision when browser suites ran concurrently; the successful full rerun did
not overlap another browser suite.

Follow-up (best-effort explicit-region inference, PATCH 401/no-store and
scrubbed-receipt HTTP tests), run sequentially on the final code tree with
`OWNHEALTH_BROWSER_GREP` unset: `pnpm verify` passed (unit: design-tokens 107,
domain 97, contracts 38, web 103, verification script 2; integration:
bootstrap 18, database 64, HTTP 117 in 10 files, Chromium 65 passed with four
opt-in screenshot tests skipped). `pnpm test:compose` then passed 48 of 48
checks, and `pnpm test:restore` then passed, including its refusal checks for a
wrong identity, a tampered archive and a non-empty target. Only this STATUS
paragraph was edited after the gates.

### Milestone 2a (2026-11-29, same host)

The generic entry model and shared mutation core are implemented. The old BP entry and
tracker-initialization routes have been removed; the read-only BP dashboard remains.
Period-count and rating representations remain deferred to their tracker ADRs.

`pnpm verify` passed: 265 unit tests, seeded old-schema upgrade, 18 bootstrap tests,
61 database tests, 95 HTTP tests and 56 browser tests; two opt-in screenshot tests were
skipped. Generation, lint, formatting, types, boundaries, build, bundle and schema-drift
checks passed. An earlier run exposed an outdated list-response assertion, which was
corrected before this pass.

`pnpm test:compose`: 48 of 48 checks passed. `pnpm test:restore`: the encrypted restore
drill passed, including a pre-migration backup, upgrade, second backup and restore, tracker
reprovisioning and role-privilege checks. Expected rejection cases print errors during the
drill. The seeded upgrade verifies multiple owners, nulls, versions, session identifiers,
exact timestamps and both occurrences of a repeated DST hour; existing tombstones are
scrubbed.

### Milestone 2b checkpoint 1, implemented and verified (2026-12-05)

The plan and draft registry ADR describe the approved multi-tracker architecture. Shared
domain code includes kind metadata, normalized payload validation, exact input bounds,
and per-kind aggregation with synthetic fixtures. An exhaustive web registry exposes only
the BP renderers and the BP kind adapter.

The diary flows are in a framework-independent `DiaryMachine`
(`components/diary/diary-machine.ts`): create, update, delete, uncertain-save
reconciliation, version conflict, current-version loading and discard confirmation.
`DiaryProvider` is a thin React binding with an unchanged context API. The machine is
parameterised by the `KindAdapter` contract defined in the same module. BP conversion, validation, payload
construction and messages live only in `blood-pressure-adapter.ts`, and BP is the only
exposed adapter. The tracker directory loads from `GET /api/v1/trackers`, and the
selected tracker is held in machine state.

Pending envelopes and in-flight locks are keyed by tracker and entry. The form draft
stays single and belongs to one draft tracker. Switching trackers (`selectTracker`) or
editing another tracker's entry requires the existing discard confirmation. An uncertain
or in-flight draft keeps its tracker and is not discarded. An internal draft-free
`recordEntry` path, intended for future one-tap events, locks only its own envelope and
retries uncertain creates with the identical envelope. No new UI, navigation or tracker
was added.

Unit tests pin current BP behaviour: create, update, delete, uncertain create and update,
identical retry, reconciliation, ID and version conflicts, current-version loading,
discard, session expiry and setup failure. Fake count-adapter tests show the following:

- a pending uncertain or in-flight BP save does not block another tracker's create or
  delete;
- a same-entry envelope blocks without sending a request;
- tracker switching and cross-tracker editing confirm discard;
- an uncertain draft cannot be switched away.

`pnpm verify` passed: 310 unit tests (web 86, domain 81, contracts 36, tokens 107),
18 bootstrap, 62 database, 98 HTTP and 58 Chromium tests, including the unchanged BP
regression and accessibility suites. Production-build screenshots are in
`apps/web/screenshots/milestone-2b-a-r4`. Compared with checkpoint 4, the desktop and
phone dashboard and desktop entry sheet show no layout or text change. Only dates and the
seeded reading count differ because the synthetic seed follows the run date. Compose and
restore gates are scheduled after checkpoint 4 of milestone 2b and were not run here.

### Milestone 2b checkpoint 2: implemented and verified (2026-12-05)

- The adapter contract and shared diary messages have been split out without changing
  BP behavior (27 targeted tests passed immediately after the split).
- Numeric, count and duration adapters and forms are exposed in the registry, using
  tracker names, units, display precision and optional bounds. Decimals remain exact
  strings; counts and durations are integers. Duration fields are Hours and Minutes
  (0–59), with Seconds (0–59) when editing a stored seconds remainder. No value is
  rounded or clamped. Out-of-bounds saves use ConfirmDialog and `confirmUnusualValue`.
  Notes, backdating, edit/delete, safe retry and conflict controls use the same machine.
- History uses the cross-tracker entries API and an independent tracker filter.
  Changing the filter or date range starts a fresh page; the API binds the cursor to
  filter, range and time zone. Rows identify the tracker with its name and local icon,
  exact kind-specific summary and measurement date/time. Archived rows stay visible,
  labelled and read-only, with an explanation; the machine rejects their actions too.
  History remains readable when every tracker is archived, and Add shows a no-active-
  trackers StatePanel rather than an unusable form.
- Add opens the form directly for one active tracker, or a phone sheet/desktop dialog
  chooser for multiple active trackers. Built-ins precede custom trackers, then creation
  time and identifier. Archived trackers are excluded; switching trackers confirms
  discard. Uncertain/in-flight drafts reopen directly and retain their envelopes.
  No tracker-creation UI or placeholder navigation was added.
- The BP recent-readings card remains independent of mixed history and its filter.
  With multiple trackers it uses a bounded BP-only request.
- API-seeded numeric/count/duration browser and HTTP fixtures cover the new flows.
  The existing accessibility walk is extended to the new history, filter, chooser,
  forms, confirmations and archived states for axe, 320 px reflow, reduced motion and
  forced colours. Production screenshots are opt-in through the existing harness.

Targeted verification: 34 diary/adapter/registry tests passed; four selected PostgreSQL
HTTP tests passed (eight unrelated cases skipped by the selector). Lint, formatting,
typechecking and a production build passed during implementation. An initial HTTP
fixture lacked the numeric unit; it was corrected and all four selected tests rerun.

Final `pnpm verify` passed (exit 0): 317 unit tests (web 93, domain 81, contracts 36,
tokens 107), 18 bootstrap, 62 database, 102 HTTP and 58 Chromium tests; the three
opt-in screenshot specs were skipped as designed. Generation, lint, formatting, types,
boundaries, production build, bundle scan, seeded upgrade and schema-drift checks passed.
`pnpm test:integration` was then rerun on the same build with
`OWNHEALTH_SCREENSHOTS=milestone-2b-b`: 18 bootstrap, 62 database, 102 HTTP and all
61 Chromium tests passed, nothing skipped.
The unchanged BP browser regressions passed, including shared range/request counts,
retry, reconciliation, preserved measurement time and keyboard/focus behavior.
The expanded axe walk passed in both themes on desktop and phone; 320 px reflow,
reduced motion and forced colours passed, including the all-archived states.

Initial browser iterations exposed a programmatic chooser-close event closing the new
form, a test helper trying to sign in an already authenticated session, and a single-BP
history subtitle change. These were corrected before the final pass. The expanded axe
walk takes about 32 seconds per theme/viewport, so its timeout was increased; assertions
were not relaxed.

Production-build screenshots: `apps/web/screenshots/milestone-2b-b/history-add`, 24 PNGs:
all-trackers history, filtered history, chooser and one form per scalar kind, each on
desktop and phone in dark and light themes. All 24 variants were checked for presence;
five representative images were visually reviewed. The existing BP screenshot suite
also ran into the new milestone folder. No commit or deployment was performed.
Compose and restore remain scheduled after checkpoint 4 of milestone 2b and were not
run at this checkpoint.

### Milestone 2b checkpoint 3: implemented and verified

- Shared domain aggregation supplies exact numeric latest/count/mean/minimum/maximum,
  count and duration totals/entry counts, bounded numeric raw points and timezone-aware
  daily points. Every daily point distinguishes observed zero from no observation.
  Missing-day drawing remains undecided.
- Owner-scoped, validated, private/no-store overview and detail APIs are documented in
  OpenAPI. The overview is summary-only and excludes archived trackers; each request
  uses one repeatable-read snapshot. Detail summaries and chart/table points share that
  snapshot. The old BP dashboard API remains compatible.
- `/` shows one summary card per active tracker. `/trackers/[trackerId]` shows the
  existing BP dashboard or scalar KPIs and an accessible data table. No generic charts,
  tracker-management UI or placeholder navigation were added. Dashboard stays active
  on detail pages. Overview and scalar loading/error/expired/empty states use StatePanel.
- Range-driven reads are gated by the visible route, including previously visited detail
  pages and BP recent readings. The cross-tracker history list is not fetched for the
  overview or generic details.
- BP browser setup/navigation and API interception targets were updated, as approved,
  for its new detail destination; its behavior assertions and legacy HTTP tests remain.

Targeted checks: 24 domain aggregation/formatting tests and two aggregation
contract tests passed; five PostgreSQL HTTP
tests passed, covering exact per-kind responses, observed zero, raw/daily thresholds,
ties, BP raw/daily parity, concurrent overview/detail reads, ownership, input validation,
empty ranges, archives and method/cache policy. Production builds passed.
Targeted production browser reruns verified batched requests, visible-only range
refetching, loading/error/real expiry, the extended 320 px walk and reduced-motion/
forced-colour scalar states. The six selected cases passed across the final two targeted
runs (five passed with one desktop reflow failure, then that case passed after its fix).
Initial browser iterations exposed hidden retained-page locators, focus setup and held
route cleanup issues. The new walk also exposed intrinsic scalar-grid overflow and
clipped desktop account text; those layouts now reflow without weakening fixtures or
overflow assertions. An earlier verification attempt stopped at a malformed import;
that was corrected before the final run.

Final `pnpm verify` passed (exit 0) with
`OWNHEALTH_SCREENSHOTS=milestone-2b-c` and no browser selector: 322 unit tests
(tokens 107, domain 84, contracts 38, web 93), 18 bootstrap, 62 PostgreSQL database,
107 HTTP and all 66 Chromium tests; nothing skipped. Generation, lint, formatting,
types, boundaries, production build, bundle scan, seeded upgrade and schema-drift
checks passed. BP behavior regressions and raw/daily HTTP parity passed. The new
overview/detail state walk passed axe in both themes on desktop and phone, 320 px
reflow, reduced motion and forced colours. The range-request test passed after visiting
several details: only the visible page refetched.

Production-build screenshots are in
[apps/web/screenshots/milestone-2b-c/aggregation](../apps/web/screenshots/milestone-2b-c/aggregation):
60 full-page PNGs (overview, each kind's detail, empty and error states, desktop/phone,
dark/light) plus 30 phone viewport captures. All 90 expected names were checked and
their timestamps verified against the final run; six representative final images were
visually reviewed. Existing BP and history/add screenshot suites also captured into
the new milestone folder.

For focused browser runs through `pnpm test:integration`, the optional
`OWNHEALTH_BROWSER_GREP` regular expression selects browser test titles; database and
HTTP suites still run in full. Leaving it unset runs every browser test.
`OWNHEALTH_BROWSER_REPEAT` is an optional positive safe integer mapped to Playwright's
`--repeat-each` (for example, `20` with a focused grep to check a race).
Unset both overrides before final verification; `pnpm verify` refuses either one,
including an empty value.
Compose and restore remain scheduled after checkpoint 4 and were not run here.
No commit or deployment was performed.

### Milestone 2b checkpoint 4 (d)

- The integration runner prints a loud partial-verification warning whenever
  `OWNHEALTH_BROWSER_GREP` is set (including empty). `pnpm verify` rejects it before
  generation; two runner-guard tests cover set, empty and unset environments.
- BP detail no longer calls the legacy route. Raw and daily legacy responses were
  captured from a real PostgreSQL/production-build run as synthetic parity fixtures
  before removing the route and OpenAPI path. Generic BP detail is checked against
  those fixtures, including exact summaries, timestamps and DST offsets. The restore
  drill now reads BP through the generic tracker detail API.
- Numeric charts show raw diamonds or daily means, without connections, and a dashed
  measurement-weighted period mean only at two or more samples. Coordinate scales
  support negative, tiny, large and identical values. Count and duration show daily
  bars with distinct solid/outlined shapes and circle/square observed-zero markers.
  Each chart has one unit, a tracker icon and a text legend.
- Totals charts accept `missingDays: 'gap' | 'zero'`, defaulting to a gap labelled
  "No entries". Explicit zero placeholders remain unobserved; tables, tooltips,
  samples and KPIs never count them. Fixture tests cover both policies and observed zero.
- Scalar chart coordinates, tooltip text and accessible rows share a response
  projection; KPI values use that response's exact summary. Daily mean rows retain
  exact sum/count; duration text retains exact seconds alongside hours/minutes/seconds.
  Existing series tokens are reused, with no new colour pairs.
- Generic overview remains summary-only: a trailing 31-day series is not recommended
  until its own range/semantics are clearly separated from a potentially 365-day
  selected range. No generic overview sparklines or per-tracker requests were added.
  Existing BP sparklines remain aria-hidden with text summaries.
- ADR 0022 is accepted. ADR 0010 was already accepted after milestone 2a; its route
  description is reconciled with retirement of the legacy endpoint. Component inventory
  and Android-mirror/chart conventions are updated.

Targeted results: two runner-guard tests and nine projection/registry tests
passed; lint and types passed. The pre-retirement capture run passed 18 bootstrap,
62 database, 107 HTTP and one selected production Chromium test. A post-retirement
targeted run passed the same PostgreSQL suites and captured BP fixture comparisons.
All five selected chart-agreement and platform cases passed after fixing Recharts'
compacted bar index: drawing now uses the original response index across missing days.
The numeric raw/daily agreement case passed again after reopening the table disclosure
following its range-driven remount.

Final gates on 2026-12-06 (Windows / Docker Desktop Linux amd64):

- `pnpm verify`, with `OWNHEALTH_SCREENSHOTS=milestone-2b-d-r3` and no browser selector,
  passed (exit 0): 329 workspace unit tests (tokens 107, contracts 38, domain 84, web 100) plus two runner-guard tests; 18 bootstrap, 62 PostgreSQL database, 107 HTTP and
  all 69 Chromium tests. Nothing was skipped. Generation, lint, formatting, types,
  boundaries, production build, bundle scan, seeded upgrade and drift checks passed.
  Axe passed in both themes on desktop and phone; 320 px reflow, reduced motion and
  forced colours include scalar raw/daily charts, totals and their designed states.
- `pnpm test:compose` passed all 48 checks (exit 0).
- `pnpm test:restore` passed the encrypted drill (exit 0), including the migrated generic
  BP dashboard reference, role checks, upgrade, negative decryption/target checks and
  restored data equivalence. Expected rejection cases print errors during the drill.
- No integration, smoke or restore-drill containers, volumes, networks or tagged images
  remained after the gates. No commit, push or deployment was performed.

The first full verification attempt passed 68 browser tests and failed the new numeric
daily-table case because the helper had not reopened the disclosure after the range
change. That helper was corrected; the case passed targeted verification and the entire
gate was repeated successfully. Assertions were not relaxed.

Final production-build screenshots are in
[milestone-2b-d-r3](../apps/web/screenshots/milestone-2b-d-r3): 198 PNGs across aggregation,
BP and history/add suites. The aggregation matrix has all 96 expected images (64 full
pages and 32 phone viewports), including numeric daily means; none predates the final
production build. Four representative final images were visually reviewed.
The earlier `milestone-2b-d` captures belong to the failed first verification, not the
final evidence. `milestone-2b-d-r2` is an earlier passing run; the whole gate (verify,
compose and restore) was repeated on the unchanged code and produced `milestone-2b-d-r3`.

Limitations: Chromium only; Android native charts remain unimplemented. Numeric daily
browser/screenshot views use a response fixture; the real 1,000/1,001 API threshold is
covered against PostgreSQL. Full-page phone captures retain fixed navigation and can
include incidental hover tooltips; viewport captures are also supplied. Generic overview
sparklines remain unimplemented by the recommendation above. Existing platform and
deployment limitations in this document still apply.

### BP range-bar visualisation (2026-12-06)

The BP chart now draws a vertical bar between each systolic and diastolic pair. In daily
mode it joins the two measurement-weighted daily averages, not individual readings.
Existing markers, mean lines, tooltips, pulse chart and accessible table remain.

Targeted verification passed: web typecheck, production build and six Chromium tests
covering paired bar geometry (including equal and reversed values), single readings,
daily mode, the changed description and forced colours on desktop and phone. Another
six Chromium tests passed for 320 px reflow, full-range chart positioning and axe in
both themes on desktop and phone. Both integration runs passed 18 bootstrap, 62
PostgreSQL database and 107 HTTP tests. The browser selectors mean these were not full
verification gates.

### Open decisions (SPEC §17.7)

- German form of address: decided as du, with neutral wording (ADR 0012).
- Mood scale labels and aggregation.
- Allocation of cigarette period counts to days.
- Lab files in the database or on a volume, the OCR engine, and whether lab data syncs to
  Android or stays server-side with upload only.
- Whether Health Connect raw heart-rate series is ever stored.

## Follow-ups

- Localisation: a regional or 24-hour format setting (dates, times and numbers follow the language only; tags are language-only).
- Localisation: Android catalogue conversion is left to the Android ADR; right-to-left languages are out of scope (new CSS uses logical properties).
- Overview sparklines: decide whether to use bounded buckets over the selected range.
- Exercise the 1,001-entry daily chart in one browser test with real entries instead of the response fixture.
- The accessible-table disclosure closes when the range changes; revisit that behavior.
- Canonicalise alias time zones when recording an entry; ADR 0011 currently treats original zones as display metadata only.
- Settings has no unsaved-edit warning when leaving the page.
- CI: split browser tests into their own job, cache pnpm and Playwright, and upload Playwright traces on failure; cancellation of superseded runs only on pull requests is already configured.
- Totals tables (count, duration) list one row per day; revisit now that the default range is 14 days (milestone 2e decision).
- Milestone 3 decisions: cigarette period-count allocation and overlap, mood scale labels and aggregation, and the zero-day rule for totals remain pending.

## Known limitations of what is implemented

- Measurements, time-zone names and user-entered tracker names are shown as stored and are not translated. Date and number formats follow the language only (no regional or 24-hour setting).
- A page request with an invalid session cookie is answered with status `200` and an
  in-response redirect, not an HTTP redirect (ADR 0004). No protected content is sent.
- Session tokens are stored unhashed in the database (ADR 0003).
- Rate limiting is in memory and may apply to all clients together behind Docker (ADR 0003).
- Password recovery is operator-only through the admin CLI; there is no self-service reset.
- The deployment is reachable only from the machine it runs on (ADR 0006).
- Prisma 7 prints an unsupported-version warning on Node 26; the target runtime is Node 24
  (ADR 0001).
- The generic BP update envelope accepts an optional nested `measurementTime` correction;
  omitting it preserves the original instant and timezone.
- Pending browser form state is in memory only. Reloading or closing the page loses it; there
  is no offline outbox, although the server stores minimal mutation receipts.
