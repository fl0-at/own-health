import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { API_V1_PATHS } from '../src/paths';
import { buildOpenApiDocument, serializeOpenApiDocument } from '../src/openapi';
import { SettingsPatchSchema } from '../src/settings';
import { TrackerMutationSchema } from '../src/entries';

type JsonSchema = Record<string, unknown>;

/**
 * Evaluates the structural JSON Schema keywords the generated document uses. Formats and
 * annotations are ignored, so it only decides cases that differ in structure.
 */
function accepts(schema: JsonSchema, value: unknown, root: JsonSchema): boolean {
  const ref = schema['$ref'];
  if (typeof ref === 'string') {
    const target = ref
      .replace(/^#\//, '')
      .split('/')
      .reduce<unknown>((node, key) => (node as JsonSchema)[key], root);
    return accepts(target as JsonSchema, value, root);
  }
  const all = (key: string) => (schema[key] as JsonSchema[] | undefined) ?? [];
  if (schema['anyOf'] && !all('anyOf').some((option) => accepts(option, value, root))) {
    return false;
  }
  if (
    schema['oneOf'] &&
    all('oneOf').filter((option) => accepts(option, value, root)).length !== 1
  ) {
    return false;
  }
  if (!all('allOf').every((option) => accepts(option, value, root))) return false;
  if ('const' in schema && schema['const'] !== value) return false;
  if (Array.isArray(schema['enum']) && !schema['enum'].includes(value)) return false;
  const type = schema['type'];
  if (type !== undefined) {
    const actual =
      value === null
        ? 'null'
        : Array.isArray(value)
          ? 'array'
          : Number.isInteger(value)
            ? 'integer'
            : typeof value;
    const types = Array.isArray(type) ? type : [type];
    if (!types.includes(actual) && !(actual === 'integer' && types.includes('number'))) {
      return false;
    }
  }
  if (typeof value === 'string') {
    if (typeof schema['minLength'] === 'number' && value.length < schema['minLength']) return false;
    if (typeof schema['maxLength'] === 'number' && value.length > schema['maxLength']) return false;
    if (typeof schema['pattern'] === 'string' && !new RegExp(schema['pattern']).test(value)) {
      return false;
    }
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const properties = (schema['properties'] as Record<string, JsonSchema> | undefined) ?? {};
    const required = (schema['required'] as string[] | undefined) ?? [];
    if (!required.every((key) => key in record)) return false;
    for (const [key, child] of Object.entries(record)) {
      const property = properties[key];
      if (property) {
        if (!accepts(property, child, root)) return false;
      } else if (schema['additionalProperties'] === false) {
        return false;
      }
    }
  }
  return true;
}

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

  it('represents the settings-patch and create-tracker alternatives the server enforces', () => {
    const document = JSON.parse(serializeOpenApiDocument()) as JsonSchema;
    const body = (path: string, method: string) =>
      (
        (document['paths'] as Record<string, Record<string, JsonSchema>>)[path]?.[method]?.[
          'requestBody'
        ] as { content: Record<string, { schema: JsonSchema }> }
      ).content['application/json']!.schema;
    const settings = body(API_V1_PATHS.settings, 'patch');
    const createTracker = body(API_V1_PATHS.trackers, 'post');

    const patch = (schemaVersion: number, changes: object) => ({
      mode: 'user',
      schemaVersion,
      baseVersion: 1,
      changes,
    });
    const create = (payload: object) => ({
      mutationId: '00000000-0000-4000-8000-000000000001',
      entityId: '00000000-0000-4000-8000-000000000002',
      operation: 'create',
      baseVersion: null,
      payload: { kind: 'count', configSchemaVersion: 1, unit: null, ...payload },
    });
    const cases: [
      string,
      JsonSchema,
      { safeParse(value: unknown): { success: boolean } },
      unknown,
      boolean,
    ][] = [
      ['v2 locale', settings, SettingsPatchSchema, patch(2, { locale: 'de' }), true],
      [
        'v2 localeSource',
        settings,
        SettingsPatchSchema,
        patch(2, { localeSource: 'default' }),
        true,
      ],
      [
        'v2 locale and localeSource',
        settings,
        SettingsPatchSchema,
        patch(2, { locale: 'de', localeSource: 'default' }),
        false,
      ],
      ['v1 units', settings, SettingsPatchSchema, patch(1, { weightUnit: 'lb' }), true],
      ['v1 locale', settings, SettingsPatchSchema, patch(1, { locale: 'de' }), false],
      [
        'v1 localeSource',
        settings,
        SettingsPatchSchema,
        patch(1, { localeSource: 'default' }),
        false,
      ],
      [
        'named custom',
        createTracker,
        TrackerMutationSchema,
        create({ name: 'Steps', builtinKey: null }),
        true,
      ],
      [
        'named custom, key omitted',
        createTracker,
        TrackerMutationSchema,
        create({ name: 'Steps' }),
        true,
      ],
      [
        'unnamed custom',
        createTracker,
        TrackerMutationSchema,
        create({ name: null, builtinKey: null }),
        false,
      ],
      ['unnamed, key omitted', createTracker, TrackerMutationSchema, create({ name: null }), false],
      [
        'unnamed built-in',
        createTracker,
        TrackerMutationSchema,
        create({ name: null, builtinKey: 'coffee' }),
        true,
      ],
      [
        'built-in, name omitted',
        createTracker,
        TrackerMutationSchema,
        create({ builtinKey: 'coffee' }),
        true,
      ],
      ['custom, name and key omitted', createTracker, TrackerMutationSchema, create({}), false],
    ];
    for (const [label, schema, zod, value, valid] of cases) {
      expect(zod.safeParse(value).success, `${label} (zod)`).toBe(valid);
      expect(accepts(schema, value, document), `${label} (OpenAPI)`).toBe(valid);
    }
    const omitted = TrackerMutationSchema.parse(create({ builtinKey: 'coffee' }));
    expect(omitted.operation === 'create' && omitted.payload.name).toBeNull();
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
        const route = `/${relative}`.replace('/route.ts', '').replaceAll(/\[([^\]/]+)\]/g, '{$1}');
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
