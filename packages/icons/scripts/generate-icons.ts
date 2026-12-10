import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderIcons } from './render-icons';

const target = fileURLToPath(new URL('../src/generated/icons.ts', import.meta.url));
writeFileSync(target, renderIcons(), 'utf8');
process.stdout.write(`Wrote ${target}\n`);
