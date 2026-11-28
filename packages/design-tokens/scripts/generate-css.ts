import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderTokensCss } from '../src/css';

const target = fileURLToPath(new URL('../generated/tokens.css', import.meta.url));
writeFileSync(target, renderTokensCss(), 'utf8');
process.stdout.write(`Wrote ${target}\n`);
