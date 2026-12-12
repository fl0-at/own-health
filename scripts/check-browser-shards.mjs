#!/usr/bin/env node
// CI result job: checks that the browser shards of this run together ran every browser
// test exactly once (scripts/browser-shards.mjs).
//
//   node scripts/check-browser-shards.mjs <folder with manifest-*.json> <merged JSON report>
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { checkShardResults } from './browser-shards.mjs';

const [folder, reportFile] = process.argv.slice(2);
if (!folder || !reportFile) {
  process.stderr.write('Usage: check-browser-shards.mjs <manifest folder> <merged JSON report>\n');
  process.exit(2);
}
try {
  const manifests = readdirSync(folder)
    .filter((name) => /^manifest-\d+-of-\d+\.json$/.test(name))
    .map((name) => JSON.parse(readFileSync(path.join(folder, name), 'utf8')));
  const report = JSON.parse(readFileSync(reportFile, 'utf8'));
  const { tests, shards, passed, skipped } = checkShardResults(manifests, report);
  process.stdout.write(
    `${tests} browser tests in ${shards} shards, each run exactly once: ` +
      `${passed} passed, ${skipped} skipped by the test itself.\n`,
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
