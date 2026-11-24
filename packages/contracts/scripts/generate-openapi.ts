import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { serializeOpenApiDocument } from '../src/openapi';

const target = fileURLToPath(new URL('../openapi/openapi.v1.json', import.meta.url));
writeFileSync(target, serializeOpenApiDocument(), 'utf8');
process.stdout.write(`Wrote ${target}\n`);
