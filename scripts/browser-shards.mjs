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

/** Every spec of a Playwright JSON report with its identifier ("file › describe › title"). */
function specsOf(report) {
  if (report.errors?.length) {
    throw new Error(`The browser test report has errors: ${report.errors[0].message}`);
  }
  const specs = [];
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const path = [spec.file, ...titles, spec.title];
      if (path.some((part) => part.includes(SEPARATOR.trim()))) {
        throw new Error(`A browser test title contains "›": ${path.join(' / ')}`);
      }
      specs.push({ id: path.join(SEPARATOR), spec });
    }
    for (const child of suite.suites ?? []) {
      visit(child, [...titles, child.title]);
    }
  };
  for (const file of report.suites ?? []) {
    visit(file, []);
  }
  return specs;
}

/**
 * Test identifiers from the JSON report of `playwright test --list --reporter=json`, in
 * report order.
 */
export function listedTests(report) {
  const ids = specsOf(report).map(({ id }) => id);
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

/**
 * Checks the shards of one CI run against each other and against their merged JSON
 * report: every shard listed the same tests, each test was assigned to exactly one shard,
 * and each ran exactly once and passed or was skipped by the test itself. Returns
 * counts; throws on the first problem.
 */
export function checkShardResults(manifests, mergedReport) {
  const total = manifests.length;
  if (total === 0) {
    throw new Error('No browser shard manifests found.');
  }
  const shards = manifests.map((manifest) => parseShard(manifest.shard));
  if (shards.some((shard) => shard.total !== total)) {
    throw new Error(`Expected ${shards[0].total} shard manifests, found ${total}.`);
  }
  if (new Set(shards.map((shard) => shard.current)).size !== total) {
    throw new Error('Two manifests are for the same shard.');
  }
  const tests = [...manifests[0].tests].sort();
  for (const manifest of manifests) {
    const listed = [...manifest.tests].sort();
    if (listed.length !== tests.length || listed.some((id, index) => id !== tests[index])) {
      throw new Error(`Shard ${manifest.shard} listed different browser tests.`);
    }
  }
  const assigned = manifests.flatMap((manifest) => manifest.assigned);
  const unique = new Set(assigned);
  if (unique.size !== assigned.length) {
    throw new Error('A browser test was assigned to more than one shard.');
  }
  const unassigned = tests.filter((id) => !unique.has(id));
  if (unassigned.length > 0 || unique.size !== tests.length) {
    throw new Error(`Browser tests in no shard: ${unassigned.join('; ') || 'unknown tests'}`);
  }

  const ran = new Map();
  for (const { id, spec } of specsOf(mergedReport)) {
    const results = spec.tests.flatMap((test) => test.results.map(() => test.status));
    ran.set(id, [...(ran.get(id) ?? []), ...results]);
  }
  const counts = { tests: tests.length, shards: total, passed: 0, skipped: 0 };
  for (const id of tests) {
    const statuses = ran.get(id) ?? [];
    if (statuses.length !== 1) {
      throw new Error(`Browser test ran ${statuses.length} times, not once: ${id}`);
    }
    if (statuses[0] === 'expected') counts.passed += 1;
    else if (statuses[0] === 'skipped') counts.skipped += 1;
    else throw new Error(`Browser test did not pass (${statuses[0]}): ${id}`);
  }
  const extra = [...ran.keys()].filter((id) => !unique.has(id));
  if (extra.length > 0) {
    throw new Error(`Browser tests ran outside the shard plan: ${extra.join('; ')}`);
  }
  return counts;
}
