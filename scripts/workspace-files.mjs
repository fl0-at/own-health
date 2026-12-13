// Readers for pnpm-workspace.yaml and pnpm-lock.yaml, enough for the guard tests in this
// folder. They read the text line by line rather than parse YAML, so the root needs no
// YAML dependency; the tests feed them fixtures in the same layout.
import { strict as assert } from 'node:assert';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The entries of a top-level map in pnpm-workspace.yaml, such as `catalog`, by key. */
export function workspaceEntries(workspace, key) {
  const section = workspace.match(
    new RegExp(`^${escape(key)}:\\s*$([\\s\\S]*?)(?=^\\S|(?![\\s\\S]))`, 'm'),
  );
  assert.ok(section, `pnpm-workspace.yaml has no ${key}`);
  const entries = section[1].matchAll(/^ {2}'?([^'#\s][^']*?)'?: *(\S+)\s*$/gm);
  return new Map([...entries].map((match) => [match[1], match[2]]));
}

/** The version of one entry in the `catalog` of pnpm-workspace.yaml. */
export function catalogVersion(workspace, name) {
  const version = workspaceEntries(workspace, 'catalog').get(name);
  assert.ok(version, `the catalog has no entry for ${name}`);
  return version;
}

/** Every version of a package that pnpm-lock.yaml resolves. */
export function lockedVersions(lockfile, name) {
  const keys = lockfile.matchAll(new RegExp(`^ {2}'?${escape(name)}@([^'(:]+)'?:`, 'gm'));
  return new Set([...keys].map((match) => match[1]));
}
