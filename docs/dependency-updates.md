# Reviewing dependency updates

Dependabot opens pull requests for the npm dependencies of the pnpm workspace, the GitHub
Actions in `.github/workflows`, the base images in `infra/docker/*Dockerfile` and the
images in `infra/compose*.yaml`. Its configuration is
[`.github/dependabot.yml`](../.github/dependabot.yml). This page says how to review those
pull requests. The rules of [`CONTRIBUTING.md`](../CONTRIBUTING.md) and ADR 0001 apply to
them as to any other upgrade.

## What Dependabot opens

- **Weekly**, at most five open pull requests per ecosystem, each labelled `dependencies`.
- **Packages released together share one pull request**, majors included: `prisma` with
  `@prisma/client` and `@prisma/adapter-pg`, `next` with `@next/eslint-plugin-next`,
  `react` with `react-dom` and their types, `use-intl` with
  `@formatjs/icu-messageformat-parser`. Updated one by one, they fail CI or drift apart.
  The groups list exact package names: Dependabot ranks the catch-all minor and patch
  group above a wildcard pattern, so a wildcard would not keep a family together. The
  catch-all group excludes every family package, because a refresh of its pull request
  would otherwise take them over. A new package of a family must be added to its group by
  name; until then it gets a pull request of its own.
- **One grouped pull request per ecosystem for the other minor and patch updates.** It can
  touch several catalog entries in `pnpm-workspace.yaml` and the lockfile at once.
- **One pull request for each other major update.**
- **No pull request for versions ADR 0001 excludes:** Prisma 8, TypeScript 6.1 and later,
  Node.js 25 and later, PostgreSQL 19 and later. These are `ignore` rules in
  `dependabot.yml`.
- **Cooldown of seven days:** a release is proposed only once it is a week old. That is
  longer than pnpm's `minimumReleaseAge` of three days, so the updated package itself
  installs in CI. Security updates are not delayed or grouped.
- Branches are named `dependabot/...`. They are an exception to the branch prefixes in
  `CONTRIBUTING.md`, as are Claude's `claude/...` branches
  ([claude-code-action.md](claude-code-action.md)).

## Before merging any Dependabot pull request

1. **"CI result" is green.** It is green only if every job passed, including all four
   browser shards, and it checks that together the shards ran every browser test exactly
   once. Never merge without the full browser suite passing. Do not merge on a partial
   run, a cancelled or skipped shard, or a bypassed ruleset. Re-running a failed job is
   fine if "CI result" is green afterwards.
2. **The diff is what the title says.** Expect changes to the catalog in
   `pnpm-workspace.yaml` (or an action's SHA and its release comment) and to
   `pnpm-lock.yaml`, and nothing else. A change to `allowBuilds`, a new package with an
   install script, or an unexpected new transitive dependency needs a closer look.
3. **The comments next to the version are still true.** If a comment in
   `pnpm-workspace.yaml` or the version table in ADR 0001 no longer holds, fix it in the
   same pull request or close the pull request. A unit test
   (`scripts/check-catalog-sync.test.mjs`) fails if `@formatjs/icu-messageformat-parser`
   is not the one version `intl-messageformat` uses, or if `next` and
   `@next/eslint-plugin-next` differ.
4. **Security overrides.** If the update changes the parent of an entry in `overrides`,
   `scripts/check-overrides.test.mjs` fails. Check whether the new parent still pins the
   vulnerable version: remove the override if not, or update its parent version in the
   test if it does.

**Merge one at a time.** The ruleset requires a branch to be up to date with `main`, so
each merge puts the other open pull requests behind. Dependabot rebases a branch by itself
only when it has a conflict, not when it is merely behind:

- on a branch with only Dependabot's commits, comment `@dependabot rebase`. If no
  "Dependabot Updates" job starts within a few minutes (it once ignored a repeated
  comment), use "Update branch" instead;
- on a branch that carries a commit of yours (see "Container images"), use "Update
  branch": Dependabot no longer rebases such a branch.

Either way CI runs in full again before the pull request can be merged.

## Major updates

Majors need all of the above, plus:

1. **Read the changelog** and any migration guide for every release between the current
   and the proposed version. Note breaking changes that affect this project in the pull
   request.
2. **Exclusions live in `dependabot.yml`, next to ADR 0001.** To allow or exclude a major,
   change ADR 0001 and the `ignore` rules in `dependabot.yml` in the same pull request. Do
   not use `@dependabot ignore` comments: GitHub stores them outside the repository, and
   they outlive the decision they record.
3. **Run the full verification locally**, as for any upgrade (ADR 0001): `pnpm verify`,
   `pnpm test:compose` and `pnpm test:restore`. Record the result in
   [`docs/STATUS.md`](STATUS.md). Update ADR 0001 if a decision there changes.

For a major release of a GitHub Action, also check its required Node.js runtime and any
changed inputs or defaults.

## Container images

Images are pinned by tag and digest, and Dependabot updates both. Dockerfiles must name
the image in a `FROM` line itself: Dependabot does not read an image from an `ARG`
default. Some versions are repeated outside the files Dependabot changes, so a few pull
requests need a commit of your own on the Dependabot branch.

- **Node.js** (`infra/docker/Dockerfile`, stage `node-runtime`): set `NODE_VERSION` in
  `.github/workflows/ci.yml` to the same version, so CI tests the Node.js release the
  images ship, and update the Node.js row of ADR 0001.
- **PostgreSQL** (`infra/docker/backup.Dockerfile`, `infra/compose.yaml`,
  `infra/compose.dev.yaml`): update the PostgreSQL rows of ADR 0001 and ADR 0006. The
  Dockerfile and the Compose files are separate ecosystems, so the same release arrives in
  two pull requests. Merge both in the same sitting, so the server and the backup image's
  `pg_dump` stay on one release. Dependabot's multi-ecosystem groups could combine them,
  but its documentation leaves open whether the other images of both ecosystems would
  then still get their own pull requests, and whether Compose is supported, so they are
  not used.
- **Caddy** (`infra/docker/caddy.Dockerfile`): update the version in ADR 0001 and
  ADR 0006.

CI's deployment job builds every image and runs the Compose smoke test and the restore
drill, so "CI result" covers them too.

## pnpm

Dependabot does not keep the pnpm version in step across the repository. Upgrade pnpm by
hand, in one `chore/` pull request, in all of these places:

- `packageManager` and `engines.pnpm` in `package.json`;
- `PNPM_VERSION` in `.github/workflows/ci.yml`;
- `npm install --global pnpm@...` in `infra/docker/Dockerfile`;
- the pnpm row of ADR 0001, and the requirements in `README.md` and `CONTRIBUTING.md`.

Then run `pnpm install`, which updates the pnpm entry in `pnpm-lock.yaml`, and the full
verification. If Dependabot proposes a pnpm update, it changes only some of these places:
finish it on its branch or close it.

## When the install fails on release age

The cooldown delays only version updates of the package being updated. A release younger
than three days fails `pnpm install --frozen-lockfile` with
`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`. That happens in two cases.

**A transitive dependency.** When Dependabot regenerates the lockfile, a transitive
dependency can resolve to a release younger than three days. Do not lower
`minimumReleaseAge` or add a `minimumReleaseAgeExclude` entry for this. Wait until the
package is three days old, then comment `@dependabot recreate` on the pull request.

**A security update.** Security updates skip the cooldown, so the fixed release may be
younger than three days. If the advisory affects OwnHealth and should not wait, a
temporary exception is allowed:

1. Check that the advisory names this release as the fix, and that the release comes
   from the package's usual publisher and repository.
2. On the Dependabot branch, add the exact version, never a bare package name, with a
   comment naming the advisory and the date the exception can be removed:

   ```yaml
   minimumReleaseAgeExclude:
     # GHSA-xxxx-xxxx-xxxx; remove once 1.2.3 is three days old (YYYY-MM-DD).
     - some-package@1.2.3
   ```

3. Once the release is three days old, remove the entry in a follow-up pull request.
   `minimumReleaseAgeExclude` stays empty otherwise.

If the advisory can wait, treat it like a transitive dependency: wait, then
`@dependabot recreate`.
