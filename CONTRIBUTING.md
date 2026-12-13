# Contributing

Thanks for your interest in OwnHealth. It is a one-person project with a written
specification ([`docs/SPEC.md`](docs/SPEC.md)) and milestone plan
([`docs/implementation-plan.md`](docs/implementation-plan.md)), so the way to contribute
is a little narrower than usual.

## Issues and pull requests

- **Issues are welcome:** bug reports, unclear documentation, accessibility or
  localisation problems, and ideas. Say what you did, what you expected and what
  happened; never attach real health data.
- **Pull requests by discussion first.** Open an issue and agree on the change before you
  write code. Unannounced pull requests may be closed, however good, because they rarely
  fit the current milestone.
- **Security problems** go through private vulnerability reporting, never a public issue
  or pull request; see [`SECURITY.md`](SECURITY.md).

## Development

Requirements: Node.js 24 LTS, pnpm 12.23.0, and Docker for the integration tests. The
[README](README.md#develop) has the full list of commands.

```bash
pnpm install --frozen-lockfile
pnpm check                  # lint, format, types, boundaries, unit tests
pnpm build && pnpm check:bundle
pnpm --filter @ownhealth/web exec playwright install chromium  # once
pnpm test:integration       # database, HTTP and browser tests on a throwaway PostgreSQL
pnpm test:compose           # the real Compose deployment over HTTPS
pnpm test:restore           # encrypted backup and restore drill
```

`pnpm check` must pass before every commit. A change is done when `pnpm verify`,
`pnpm test:compose` and `pnpm test:restore` pass and CI's "CI result" check is green.

## Branches

- Name a branch after the kind of change, with a short, lowercase, hyphenated name:
  - `fix/<name-of-fix>` for a bug fix, for example `fix/theme-panel-focus`;
  - `feat/<name-of-feature>` for a new feature;
  - `docs/<title>` for a change to documentation only;
  - `refactor/<name>` for restructuring code without changing behaviour;
  - `test/<name>` for adding or fixing tests only;
  - `chore/<name>` for maintenance: build, CI, dependency updates, tooling and repository
    housekeeping, for example `chore/ci-performance`.
- Branches that tools create keep the tool's own prefix: `dependabot/` for Dependabot
  and `claude/` for Claude working on an issue
  ([`docs/claude-code-action.md`](docs/claude-code-action.md)).
- If a change fits more than one prefix, use the one for its main purpose: a bug fix with
  its regression test is `fix/`, a dependency update for a security advisory is `chore/`.
- Nothing is pushed to `main` directly. Every change is merged through a pull request with
  a merge commit once "CI result" is green.
- **Milestones until 1.0:** until the 1.0 release (milestone 4d of the
  [implementation plan](docs/implementation-plan.md)), the maintainer builds each milestone
  or checkpoint group on one branch named `milestone-<id>-<slug>` and tags its merge
  commit `milestone-<id>`, so that every step towards 1.0 stays documented and aligned with
  the plan. How work is organised after 1.0 is not decided yet; this file will say so when
  it changes.

## Rules

- Follow the specification, the ADRs in [`docs/adr/`](docs/adr) and the rules in
  [`.github/copilot-instructions.md`](.github/copilot-instructions.md). Record a changed
  decision in an ADR, and keep [`docs/STATUS.md`](docs/STATUS.md) accurate: nothing is
  claimed without a test or a recorded verification.
- Dependencies are pinned exactly in the `catalog` of `pnpm-workspace.yaml`; explain any
  addition or upgrade. Dependabot pull requests are reviewed as described in
  [`docs/dependency-updates.md`](docs/dependency-updates.md).

## AI-assisted contributions

This project is itself built with heavy AI assistance. AI-assisted contributions are
welcome on the same terms as any other: they must pass the same checks and tests, follow
the same rules, and the contributor is responsible for understanding and standing behind
every line they submit. Say in the pull request if a tool wrote substantial parts.

By contributing you agree that your contribution is licensed under the
[MIT License](LICENSE).
