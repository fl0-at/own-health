// Readers for pnpm-workspace.yaml and pnpm-lock.yaml, enough for the guard tests in this
// folder. They read the text line by line rather than parse YAML, so the root needs no
// YAML dependency; the tests feed them fixtures in the same layout.
import { strict as assert } from 'node:assert';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** `  key: value`, the key bare or quoted, optionally followed by a comment. */
const ENTRY = /^ {2}(?:'([^']+)'|"([^"]+)"|([^\s'"#][^:]*?)): +(\S+?)(?: +#.*)?\s*$/;

/**
 * The entries of a top-level map, such as `catalog` in pnpm-workspace.yaml or `overrides`
 * in pnpm-lock.yaml, by key; empty if the map is absent. The map ends at the next
 * top-level key. Blank lines and comments, at any indentation, are skipped; any other line
 * that is not a `key: value` entry fails, so no entry is skipped silently.
 */
export function topLevelMap(text, key, file) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^${escape(key)}:\\s*$`).test(line));
  const entries = new Map();
  if (start === -1) return entries;
  for (const line of lines.slice(start + 1)) {
    if (/^[^\s#]/.test(line)) break;
    if (/^\s*(#.*)?$/.test(line)) continue;
    const entry = line.match(ENTRY);
    assert.ok(entry, `${file}: cannot read this line of ${key}: ${line.trim()}`);
    entries.set(entry[1] ?? entry[2] ?? entry[3], entry[4]);
  }
  return entries;
}

/** The version of one entry in the `catalog` of pnpm-workspace.yaml. */
export function catalogVersion(workspace, name) {
  const version = topLevelMap(workspace, 'catalog', 'pnpm-workspace.yaml').get(name);
  assert.ok(version, `the catalog has no entry for ${name}`);
  return version;
}

/** Every version of a package that pnpm-lock.yaml resolves. */
export function lockedVersions(lockfile, name) {
  const keys = lockfile.matchAll(new RegExp(`^ {2}'?${escape(name)}@([^'(:]+)'?:`, 'gm'));
  return new Set([...keys].map((match) => match[1]));
}
