import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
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

  it('declares 405 for every route that has method-not-allowed handlers', () => {
    const root = fileURLToPath(new URL('../../../', import.meta.url));
    const routesRoot = path.join(root, 'apps', 'web', 'src', 'app', 'api', 'v1');
    const document = buildOpenApiDocument();
    const documentedPaths = document.paths ?? {};
    const unresolved: string[] = [];

    const walk = (directory: string): void => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          walk(absolute);
          continue;
        }
        if (entry.name !== 'route.ts') continue;
        const source = readFileSync(absolute, 'utf8');
        if (!source.includes('methodNotAllowed(')) continue;
        const relative = path.relative(routesRoot, absolute).replaceAll('\\', '/');
        const route = `/${relative}`
          .replace('/route.ts', '')
          .replaceAll(/\[([^\]/]+)\]/g, '{$1}');
        const apiPath = `/api/v1${route}`;
        const pathItem = documentedPaths[apiPath];
        if (!pathItem) {
          unresolved.push(`${apiPath} is missing from OpenAPI`);
          continue;
        }
        for (const method of [
          'get',
          'post',
          'put',
          'patch',
          'delete',
          'options',
          'head',
          'trace',
        ] as const) {
          const operation = pathItem[method];
          if (!operation) continue;
          if (!operation.responses || !('405' in operation.responses)) {
            unresolved.push(`${method.toUpperCase()} ${apiPath} is missing 405`);
          }
        }
      }
    };

    walk(routesRoot);
    expect(unresolved).toEqual([]);
    expect(Object.keys(documentedPaths).sort()).toEqual(Object.values(API_V1_PATHS).sort());
  });
});
