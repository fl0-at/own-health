import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { API_V1_PATHS } from '../src/paths';
import { buildOpenApiDocument, serializeOpenApiDocument } from '../src/openapi';

describe('OpenAPI document', () => {
  it('matches the committed openapi.v1.json (run `pnpm openapi` after changing contracts)', () => {
    const committed = readFileSync(
      fileURLToPath(new URL('../openapi/openapi.v1.json', import.meta.url)),
      'utf8',
    );
    expect(committed.replaceAll('\r\n', '\n')).toBe(serializeOpenApiDocument());
  });

  it('describes exactly the implemented endpoints', () => {
    const document = buildOpenApiDocument();
    expect(Object.keys(document.paths ?? {}).sort()).toEqual(Object.values(API_V1_PATHS).sort());
  });

  it('does not expose a registration endpoint', () => {
    const paths = Object.keys(buildOpenApiDocument().paths ?? {});
    expect(paths.some((path) => /sign-?up|register/i.test(path))).toBe(false);
  });
});
