// Splits the Playwright browser suite into shards of about equal duration.
//
// Playwright's own --shard splits by test count in file order, which would put every
// accessibility walk (about three quarters of the suite's time) into the first shard.
// Instead, scripts/run-integration.mjs lists every test (`playwright test --list`),
// plans the shards here from estimated durations and runs one shard with
// `--test-list`. Each test lands in exactly one shard by construction, and the CI result
// job checks the merged report against the full list.

/** Separator of the title path in Playwright's --list and --test-list formats. */
const SEPARATOR = ' › ';

/**
 * Estimated seconds per test, measured in CI (median runner, December 2026). Only tests
 * that take clearly longer than the default are listed. Estimates only steer the
 * balance: a wrong or missing entry makes shards uneven, never incomplete.
 */
const ESTIMATES = [
  [/^accessibility\.spec\.ts › every page and state › passes axe and reflows /, 80],
  [/^accessibility\.spec\.ts › every page and state › reflows longer text /, 34],
  [/^accessibility\.spec\.ts › in forced colours/, 27],
  [/^accessibility\.spec\.ts › with reduced motion/, 17],
  [/^settings\.spec\.ts › captures checkpoint 4 /, 29],
  [/^trackers\.spec\.ts › /, 10],
  [/^aggregation\.spec\.ts › aggregation views support reduced motion/, 8],
  [/^settings\.spec\.ts › settings API-created weight /, 9],
  [/^german\.spec\.ts › German weight entry/, 8],
  [/^history\.spec\.ts › automated accessibility checks › /, 7],
];
const DEFAULT_ESTIMATE = 2.5;

export function estimatedSeconds(id) {
  return ESTIMATES.find(([pattern]) => pattern.test(id))?.[1] ?? DEFAULT_ESTIMATE;
}

/** Parses "current/total", for example "2/4". */
export function parseShard(value) {
  const match = /^([1-9]\d?)\/([1-9]\d?)$/.exec(value ?? '');
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || current > total) {
    throw new Error('OWNHEALTH_BROWSER_SHARD must be "current/total", for example "2/4".');
  }
  return { current, total };
}

/**
 * Test identifiers ("file › describe › title") from the JSON report of
 * `playwright test --list --reporter=json`, in report order.
 */
export function listedTests(report) {
  if (report.errors?.length) {
    throw new Error(`Listing the browser tests failed: ${report.errors[0].message}`);
  }
  const ids = [];
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const path = [spec.file, ...titles, spec.title];
      if (path.some((part) => part.includes(SEPARATOR.trim()))) {
        throw new Error(`A browser test title contains "›": ${path.join(' / ')}`);
      }
      ids.push(path.join(SEPARATOR));
    }
    for (const child of suite.suites ?? []) {
      visit(child, [...titles, child.title]);
    }
  };
  for (const file of report.suites ?? []) {
    visit(file, []);
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error('Two browser tests have the same file and title path.');
  }
  return ids;
}

/**
 * Assigns every test to one of `total` shards: longest estimate first, each to the shard
 * with the least estimated time so far. Deterministic for the same list.
 */
export function planShards(ids, total) {
  const shards = Array.from({ length: total }, () => ({ seconds: 0, tests: [] }));
  const order = [...ids].sort(
    (a, b) => estimatedSeconds(b) - estimatedSeconds(a) || (a < b ? -1 : a > b ? 1 : 0),
  );
  for (const id of order) {
    const lightest = shards.reduce((best, shard) => (shard.seconds < best.seconds ? shard : best));
    lightest.seconds += estimatedSeconds(id);
    lightest.tests.push(id);
  }
  const position = new Map(ids.map((id, index) => [id, index]));
  for (const shard of shards) {
    shard.tests.sort((a, b) => position.get(a) - position.get(b));
  }
  return shards;
}

/** The --test-list file for one shard. */
export function testListFile(tests) {
  return `${tests.join('\n')}\n`;
}
