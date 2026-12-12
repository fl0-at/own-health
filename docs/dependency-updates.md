# Reviewing dependency updates

Dependabot opens pull requests for the npm dependencies of the pnpm workspace, the GitHub
Actions in `.github/workflows`, the base images in `infra/docker/*Dockerfile` and the
images in `infra/compose*.yaml`. Its configuration is
[`.github/dependabot.yml`](../.github/dependabot.yml). This page says how to review those
pull requests. The rules of [`CONTRIBUTING.md`](../CONTRIBUTING.md) and ADR 0001 apply to
them as to any other upgrade.

## What Dependabot opens

- **Weekly**, at most five open pull requests per ecosystem, each labelled `dependencies`.
- **One grouped pull request per ecosystem for minor and patch updates.** It can touch
  several catalog entries in `pnpm-workspace.yaml` and the lockfile at once.
- **One pull request per major update.**
- **Cooldown of seven days:** a release is proposed only once it is a week old. That is
  longer than pnpm's `minimumReleaseAge` of three days, so the updated package itself
  installs in CI. Security updates are not delayed or grouped.
- Branches are named `dependabot/...`. They are the one exception to the branch prefixes
  in `CONTRIBUTING.md`.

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
3. **The comments next to the version are still true.** Some catalog entries must move
   together: for example, `next` and `@next/eslint-plugin-next` are released together, and
   `@formatjs/icu-messageformat-parser` stays at the version that `use-intl` uses. If a
   comment or the version table in ADR 0001 no longer holds, fix it in the same pull
   request or close the pull request.
4. **Security overrides.** If the update lifts a parent past an entry in `overrides`,
   remove that override, as its comment says.

## Major updates

Majors need all of the above, plus:

1. **Read the changelog** and any migration guide for every release between the current
   and the proposed version. Note breaking changes that affect this project in the pull
   request.
2. **Check ADR 0001 for an exclusion.** For example, `prisma` stays on 7 and `typescript`
   on 6 until the ADR says otherwise. If the ADR excludes the major, close the pull
   request with the comment `@dependabot ignore this major version`.
3. **Run the full verification locally**, as for any upgrade (ADR 0001): `pnpm verify`,
   `pnpm test:compose` and `pnpm test:restore`. Record the result in
   [`docs/STATUS.md`](STATUS.md). Update ADR 0001 if a decision there changes.

For a major release of a GitHub Action, also check its required Node.js runtime and any
changed inputs or defaults.

## Container images

Images are pinned by tag and digest, and Dependabot updates both. Dockerfiles must name
the image in the `FROM` line itself: Dependabot does not read an image from an `ARG`
default. Some versions are repeated outside the files Dependabot changes, so a few
pull requests need a commit of your own on the Dependabot branch. After such a commit,
Dependabot no longer rebases that branch.

- **Node.js** (`infra/docker/Dockerfile`): set `NODE_VERSION` in
  `.github/workflows/ci.yml` to the same version, so CI tests the Node.js release the
  images ship. Update the Node.js row of ADR 0001. ADR 0001 keeps Node.js 24, so ignore
  a major update to 26 until the ADR changes.
- **PostgreSQL** (`infra/docker/backup.Dockerfile`, `infra/compose.yaml`,
  `infra/compose.dev.yaml`): the Dockerfile and the Compose files are separate
  ecosystems, so the same release arrives in two pull requests. Merge both in the same
  sitting, so the server and the backup image's `pg_dump` stay on one release. Update the
  PostgreSQL row of ADR 0001. PostgreSQL 19 is excluded until Prisma ORM 7 supports it
  (ADR 0001).
- **Caddy** (`infra/docker/caddy.Dockerfile`): update the version in ADR 0001 and
  ADR 0006.

CI's deployment job builds every image and runs the Compose smoke test and the restore
drill, so "CI result" covers them too.

## When the install fails on release age

The cooldown applies only to the package being updated. When Dependabot regenerates the
lockfile, a transitive dependency can resolve to a release younger than three days. CI
then fails in `pnpm install --frozen-lockfile` with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`.

Do not lower `minimumReleaseAge` or add a `minimumReleaseAgeExclude` entry for this. Wait
until the package is three days old, then comment `@dependabot recreate` on the pull
request.
