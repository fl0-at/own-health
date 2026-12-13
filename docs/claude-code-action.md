# Claude in GitHub Actions

Two workflows run Claude Code through
[`anthropics/claude-code-action`](https://github.com/anthropics/claude-code-action):

| Workflow                                                      | Runs when                                                                                              | Can                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| [`claude-review.yml`](../.github/workflows/claude-review.yml) | a pull request is opened, marked ready for review or reopened, unless it is a draft or from Dependabot | read the repository and the pull request, and comment on it                |
| [`claude.yml`](../.github/workflows/claude.yml)               | the owner or a collaborator mentions `@claude` in a comment, a diff comment or a review                | answer, and commit to a pull request's branch or to a new `claude/` branch |

Neither is a required check. "CI result" stays the only gate for merging, and Claude
never merges: it cannot push to `main`, which the ruleset protects.

## One-time setup

1. **Create the secret `CLAUDE_CODE_OAUTH_TOKEN`.** Both workflows read only this secret.
   It is a long-lived token for your Claude subscription (Pro or Max):
   1. On your own machine, run `claude setup-token`. It opens the browser to sign in and
      prints the token once.
   2. Store it without echoing it into a log or your shell history:
      `gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo fl0-at/own-health` and paste the token
      at the prompt. Or: Settings → Secrets and variables → Actions → New repository
      secret.
   3. Note when it expires, and repeat these steps before then.

   **API key instead:** create a key in the [Claude Console](https://platform.claude.com),
   store it as `ANTHROPIC_API_KEY` in the same way, and in both workflows replace
   `claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}` with
   `anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}`. Set only one of the two inputs.

2. **Allow the action's own dependency.** The repository allows only GitHub-owned actions
   and `anthropics/claude-code-action@*`, pinned to a SHA. The action installs Bun with
   `oven-sh/setup-bun`, which GitHub checks against the same list. Add
   `oven-sh/setup-bun@*` under Settings → Actions → General → "Allow specified actions",
   or every run fails at "Set up job". The action pins it to a SHA itself.

3. **Install the [Claude GitHub App](https://github.com/apps/claude)** on the repository.
   Both workflows work with a token of this app, so Claude comments and pushes as
   `claude[bot]`.

## Using it

### Automatic review

Open a pull request as ready for review, or mark a draft ready. Claude reads the change
with the specification, `.github/copilot-instructions.md`, `docs/design-system.md`, the
ADRs and `docs/STATUS.md`, then posts inline comments and one summary comment. It checks
for bugs, security, test gaps, accessibility, en/de catalogue parity, client bundle
budgets and adherence to the recorded decisions. It does not propose changes that
contradict a recorded decision; when one looks wrong, it says so in a separate section.

- **Pushes do not trigger a review.** To review again after changes, close and reopen the
  pull request, or mention `@claude` with what to look at.
- **Drafts are not reviewed.** A draft is reviewed once, when it is marked ready.
- Dependabot pull requests are reviewed by hand ([dependency-updates.md](dependency-updates.md)).
- The review cannot build or run anything. CI measures bundle sizes and runs the tests;
  the review only reads.

### @claude

Write `@claude` and the request in a comment on an issue or a pull request, a comment on
a line of the diff, or a review. Claude posts a comment that it updates while it works.

- **Who:** only comments by the repository owner or a collaborator start a run
  (`author_association` `OWNER` or `COLLABORATOR`); the action also checks write access.
  Anyone else's mention is ignored.
- **On a pull request** Claude can commit to its branch. **On an issue** it commits to a
  new branch `claude/issue-<number>-<time>` and links to a page that opens a pull request;
  it does not open one itself. These branches are an exception to the branch prefixes of
  [CONTRIBUTING.md](../CONTRIBUTING.md), like Dependabot's.
- **Claude works as `claude[bot]`.** It comments and pushes with a token of the Claude
  GitHub App, so CI runs on its commits like on anyone else's. A push does not start a new
  review.
- **Debugging CI.** On a pull request, Claude can read its workflow runs and download job
  logs, for example `@claude CI failed on the last push, find out why`. It reads them; it
  cannot re-run a workflow.
- **A fixed tool list.** Claude can read files, edit files in the checkout, commit and
  push, update its comment, read the pull request's CI runs and job logs, and run
  `git status`, `git diff`, `git log`, `gh pr view`, `gh pr diff` and `gh issue view`.
  Every other tool call is denied, rather than left to
  the action's default "auto" mode, where a safety review decides. It pushes only to the
  branch of the run: the action's push command refuses any other.
- **Claude cannot run the checks or tests** in this job: it cannot install anything, and
  PostgreSQL and Playwright are not set up. Treat every change it makes as unverified
  until CI is green. To let it run a command, add a narrow rule to `--allowedTools` in
  `claude.yml`.
- Claude reads the project rules from `.github/copilot-instructions.md`, as the workflow's
  extra system prompt tells it. There is no `CLAUDE.md`.

### Repeated triggers

A newer trigger cancels the run still going for the same pull request or issue: a second
`@claude` cancels the first, a reopen cancels a running review. A cancelled `@claude` run
leaves its progress comment as it was, and may already have pushed some commits. The two
workflows do not cancel each other. Every job stops after its time limit: 30 minutes for
a review, 45 for `@claude`.

## Limitation: the workflows must be on `main`

Merge both workflows into `main` before relying on them.

- `issue_comment` runs only the workflow on the default branch, so `@claude` in an issue
  or a pull request's conversation does nothing until `claude.yml` is on `main`.
- `pull_request`, `pull_request_review` and `pull_request_review_comment` run the workflow
  as it is in the pull request. A pull request can therefore add or change these
  workflows, prompt included, for its own runs. Forks get no secrets on these events and
  the action skips them; collaborators' branches run with the secret.
- Before it hands out the app token, Anthropic's token exchange checks the running
  workflow against `main`. On a pull request that adds or changes one of these workflows,
  its runs may therefore skip with a "workflow validation" warning until the change is
  merged.

## What it costs

**GitHub Actions:** the repository is public, so standard GitHub-hosted runners cost
nothing. A run takes a few minutes; the limits above cap it.

**Claude, with `CLAUDE_CODE_OAUTH_TOKEN`:** runs draw on the usage limits of the
subscription the token belongs to, the same limits as your interactive Claude Code use.
There is no separate bill. A long review can use up a share of the current limit window
and slow down your own sessions until it resets.

**Claude, with `ANTHROPIC_API_KEY`:** billed per token to the Console organization of the
key, at the prices on the
[pricing page](https://platform.claude.com/docs/en/about-claude/pricing). The review runs
on Claude Opus 5.5 (`--model` in `claude-review.yml`); `@claude` runs on Claude Code's
default model. The first review, on the default Claude Sonnet 5.5 before the review was
moved to Claude Opus 5.5, took 6 turns and 24 seconds and reported an equivalent API cost
of $0.12. That review read little; one on Claude Opus 5.5 that reads the listed documents
takes more turns and costs more, and the cost grows with the size of the pull request.
The Console's usage page shows the real cost per day.

What keeps the cost down: no review on pushes or drafts, one run at a time per pull
request, the time limits, and the read-only tool list of the review.

## Security

- **Permissions.** Both workflows grant nothing at workflow level. Each job's own token
  has `contents: read` and `id-token: write`: enough to check out the repository and to
  fetch the OIDC token that the action exchanges at Anthropic for a token of the Claude
  GitHub App. Each workflow requests that token with only the permissions it needs
  (`additional_permissions`):
  - review: read contents, write pull requests (to comment), read issues;
  - `@claude`: write contents, pull requests and issues (to answer on an issue).

  The `@claude` job's own token also has `actions: read`: the action's CI tools use it,
  not the app token, to read a pull request's workflow runs and job logs. Job logs are
  text the pull request's code can write; Claude is told to treat them as data.

  The token cannot exceed what the app was installed with. It expires after an hour, and
  the action has it revoked when a run is cancelled or times out.

- **The secret is never printed.** It is passed only as an action input, and no step
  echoes it. Do not set `show_full_output`, and do not turn on debug logging
  (`ACTIONS_STEP_DEBUG`): it turns on full output, which can contain tool results with
  secrets, in public logs.
- **Text from others.** Only the owner and collaborators start a run, but Claude still
  reads everything in the issue or pull request, including other people's comments. The
  action strips hidden markup, the workflow tells Claude to follow only the person who
  mentioned it, and the fixed tool lists limit what injected text could make it do. Read
  untrusted text yourself before asking Claude to act on it.
- **The review cannot change anything:** its tools are limited to reading the repository,
  `gh pr view`, `gh pr diff`, `gh pr comment` and inline comments, and any other tool call
  is denied.

## Updating the action

Dependabot's GitHub Actions updates bump the pinned SHA and its release comment in both
workflows. Before merging one, read the action's release notes between the two versions,
and check that its `action.yml` uses no new action outside the allow-list. A new one fails
"Set up job" on the next run, which happens only after the merge, because these workflows
do not run on Dependabot's pull requests.
