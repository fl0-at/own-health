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

## Rules

- **One branch per milestone or checkpoint group**, named `milestone-<id>-<slug>`.
  Nothing is pushed to `main` directly; it is merged through a pull request with a merge
  commit once "CI result" is green, and the merge commit is tagged `milestone-<id>`.
- Follow the specification, the ADRs in [`docs/adr/`](docs/adr) and the rules in
  [`.github/copilot-instructions.md`](.github/copilot-instructions.md). Record a changed
  decision in an ADR, and keep [`docs/STATUS.md`](docs/STATUS.md) accurate: nothing is
  claimed without a test or a recorded verification.
- Dependencies are pinned exactly in the `catalog` of `pnpm-workspace.yaml`; explain any
  addition or upgrade.

## AI-assisted contributions

This project is itself built with heavy AI assistance. AI-assisted contributions are
welcome on the same terms as any other: they must pass the same checks and tests, follow
the same rules, and the contributor is responsible for understanding and standing behind
every line they submit. Say in the pull request if a tool wrote substantial parts.

By contributing you agree that your contribution is licensed under the
[MIT License](LICENSE).
