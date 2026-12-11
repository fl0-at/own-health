import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderIcons } from './render-icons';

const target = fileURLToPath(new URL('../src/generated', import.meta.url));
mkdirSync(target, { recursive: true });
const files = renderIcons();
// Icons removed from the list lose their module.
for (const file of readdirSync(target)) {
  if (!files.has(file)) rmSync(path.join(target, file));
}
for (const [file, content] of files) writeFileSync(path.join(target, file), content, 'utf8');
process.stdout.write(`Wrote ${String(files.size)} files to ${target}\n`);
