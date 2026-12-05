import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { NO_STORE_CACHE_CONTROL, ProblemSchema } from '@ownhealth/contracts';
import { describe, expect, it } from 'vitest';

import { request } from '../support/app';

const METHOD_ORDER = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
const METHOD_CANDIDATES = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

function openApiPaths(): Readonly<Record<string, Readonly<Record<string, unknown>>>> {
  const file = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../../packages/contracts/openapi/openapi.v1.json',
  );
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
    paths: Record<string, Record<string, unknown>>;
  };
  return parsed.paths;
}

function normalizeAllow(methods: readonly string[]): string {
  const allow = new Set(methods.map((method) => method.toUpperCase()));
  if (allow.has('GET')) allow.add('HEAD');
  return [...allow]
    .sort(
      (a, b) =>
        METHOD_ORDER.indexOf(a as (typeof METHOD_ORDER)[number]) -
        METHOD_ORDER.indexOf(b as (typeof METHOD_ORDER)[number]),
    )
    .join(', ');
}

function concretePath(template: string): string {
  return template
    .replaceAll('{trackerId}', '11111111-1111-4111-8111-111111111111')
    .replaceAll('{id}', randomUUID());
}

describe('unsupported methods', () => {
  it('return 405 with the standard problem contract on every documented route', async () => {
    for (const [template, operations] of Object.entries(openApiPaths())) {
      const supported = Object.keys(operations)
        .map((method) => method.toUpperCase())
        .filter((method) => METHOD_ORDER.includes(method as (typeof METHOD_ORDER)[number]));
      const unsupported = METHOD_CANDIDATES.find((method) => !supported.includes(method));
      expect(unsupported, `No unsupported method candidate for ${template}`).toBeDefined();
      if (!unsupported) {
        throw new Error(`No unsupported method candidate for ${template}`);
      }
      const response = await request(concretePath(template), { method: unsupported });
      expect(response.status, template).toBe(405);
      expect(response.headers.get('cache-control'), template).toBe(NO_STORE_CACHE_CONTROL);
      expect(response.headers.get('allow'), template).toBe(normalizeAllow(supported));
      expect(ProblemSchema.parse(await response.json()).code, template).toBe('invalid_request');
    }
  });
});
