import { createDocument, type ZodOpenApiResponseObject } from 'zod-openapi';

import { LoginRequestSchema, LoginResponseSchema, SessionResponseSchema } from './auth';
import {
  BloodPressureEntrySchema,
  BloodPressureTrackerResponseSchema,
  CreateBloodPressureEntryRequestSchema,
  DashboardQuerySchema,
  DashboardResponseSchema,
  DeleteBloodPressureEntryRequestSchema,
  EntryListQuerySchema,
  EntryListResponseSchema,
  UpdateBloodPressureEntryRequestSchema,
  VersionConflictResponseSchema,
} from './diary';
import { HealthResponseSchema } from './health';
import { API_V1_PATHS, NO_STORE_CACHE_CONTROL } from './paths';
import { ProblemSchema } from './problem';
import * as z from 'zod';

const SESSION_COOKIE_SECURITY = 'sessionCookie';

function problem(description: string): ZodOpenApiResponseObject {
  return {
    description,
    content: { 'application/json': { schema: ProblemSchema } },
  };
}

/**
 * Builds the OpenAPI 3.1 document for the implemented part of /api/v1.
 * Only endpoints that exist are described; planned endpoints are not listed.
 */
export function buildOpenApiDocument(): ReturnType<typeof createDocument> {
  return createDocument({
    openapi: '3.1.0',
    info: {
      title: 'OwnHealth API',
      version: '1.0.0-alpha.1',
      description: [
        'Private, self-hosted personal health diary. Your health. Your data.',
        '',
        `Every response is sent with \`Cache-Control: ${NO_STORE_CACHE_CONTROL}\`.`,
        'Browser sessions are opaque server-side sessions carried in an HttpOnly, Secure,',
        'SameSite cookie. State-changing requests must carry an `Origin` header equal to',
        'the configured application origin.',
      ].join('\n'),
    },
    tags: [
      { name: 'auth', description: 'Browser session authentication' },
      { name: 'health', description: 'Liveness and readiness probes' },
      { name: 'diary', description: 'Blood-pressure tracker and entries' },
    ],
    components: {
      securitySchemes: {
        [SESSION_COOKIE_SECURITY]: {
          type: 'apiKey',
          in: 'cookie',
          name: '__Secure-ownhealth.session_token',
          description: 'Opaque server-side session cookie set by POST /api/v1/auth/login.',
        },
      },
    },
    paths: {
      [API_V1_PATHS.authLogin]: {
        post: {
          tags: ['auth'],
          operationId: 'login',
          summary: 'Sign in with e-mail and password',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: LoginRequestSchema } },
          },
          responses: {
            '200': {
              description: 'Signed in. The session cookie is set.',
              content: { 'application/json': { schema: LoginResponseSchema } },
            },
            '400': problem('Malformed request body.'),
            '401': problem(
              'Unknown e-mail or wrong password. The two cases are indistinguishable.',
            ),
            '403': problem('Missing or untrusted Origin header.'),
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '429': problem('Too many attempts. Retry after the Retry-After delay.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.authLogout]: {
        post: {
          tags: ['auth'],
          operationId: 'logout',
          summary: 'Revoke the current session',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }, {}],
          responses: {
            '204': {
              description:
                'The session, if any, is revoked server-side and the cookie is cleared. Idempotent.',
            },
            '403': problem('Missing or untrusted Origin header.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.authSession]: {
        get: {
          tags: ['auth'],
          operationId: 'getSession',
          summary: 'Return the signed-in user of the current session',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          responses: {
            '200': {
              description: 'The session is valid.',
              content: { 'application/json': { schema: SessionResponseSchema } },
            },
            '401': problem('No valid session.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.healthLive]: {
        get: {
          tags: ['health'],
          operationId: 'healthLive',
          summary: 'Liveness: the process answers requests',
          responses: {
            '200': {
              description: 'Alive.',
              content: { 'application/json': { schema: HealthResponseSchema } },
            },
          },
        },
      },
      [API_V1_PATHS.healthReady]: {
        get: {
          tags: ['health'],
          operationId: 'healthReady',
          summary: 'Readiness: the database is reachable',
          responses: {
            '200': {
              description: 'Ready.',
              content: { 'application/json': { schema: HealthResponseSchema } },
            },
            '503': {
              description: 'Not ready.',
              content: { 'application/json': { schema: HealthResponseSchema } },
            },
          },
        },
      },
      [API_V1_PATHS.bloodPressureTracker]: {
        put: {
          tags: ['diary'],
          operationId: 'initializeBloodPressureTracker',
          summary: 'Create or return the owner’s built-in blood-pressure tracker',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          responses: {
            '200': {
              description: 'The tracker exists after this operation; safe to repeat.',
              content: { 'application/json': { schema: BloodPressureTrackerResponseSchema } },
            },
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.bloodPressureDashboard]: {
        get: {
          tags: ['diary'],
          operationId: 'getBloodPressureDashboard',
          summary: 'Get a consistent, timezone-aware BP summary and chart',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { query: DashboardQuerySchema },
          responses: {
            '200': {
              description: 'Summary and chart data for the inclusive local-date range.',
              content: { 'application/json': { schema: DashboardResponseSchema } },
            },
            '400': problem('Invalid query, timezone or date range.'),
            '401': problem('No valid browser session.'),
            '409': problem('The built-in tracker has not been initialized.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.entries]: {
        get: {
          tags: ['diary'],
          operationId: 'listBloodPressureEntries',
          summary: 'List the owner’s BP entries in stable newest-first pages',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { query: EntryListQuerySchema },
          responses: {
            '200': {
              description: 'One page, ordered by measurement instant and identifier.',
              content: { 'application/json': { schema: EntryListResponseSchema } },
            },
            '400': problem('Invalid query, timezone or date range.'),
            '401': problem('No valid browser session.'),
            '409': problem('The built-in tracker has not been initialized.'),
          },
        },
        post: {
          tags: ['diary'],
          operationId: 'createBloodPressureEntry',
          summary: 'Create a BP entry with a stable client-generated identifier',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: CreateBloodPressureEntryRequestSchema } },
          },
          responses: {
            '201': {
              description: 'Created. Reuse the same entry identifier and payload on retry.',
              content: { 'application/json': { schema: BloodPressureEntrySchema } },
            },
            '200': {
              description: 'Idempotent replay of the already persisted entry.',
              content: { 'application/json': { schema: BloodPressureEntrySchema } },
            },
            '400': problem('Malformed request or local measurement time.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '409': problem('Tracker missing or entry identifier reused with different data.'),
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
          },
        },
      },
      [API_V1_PATHS.entry]: {
        get: {
          tags: ['diary'],
          operationId: 'getBloodPressureEntry',
          summary: 'Read one BP entry owned by the current user',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ id: z.uuid() }) },
          responses: {
            '200': {
              description: 'The owned, non-deleted entry.',
              content: { 'application/json': { schema: BloodPressureEntrySchema } },
            },
            '400': problem('Invalid entry identifier.'),
            '401': problem('No valid browser session.'),
            '404': problem('The entry does not exist or is not owned by the current user.'),
          },
        },
        put: {
          tags: ['diary'],
          operationId: 'updateBloodPressureEntry',
          summary: 'Update an entry only if its version still matches',
          description:
            'Omit measurementTime to preserve the stored instant and original timezone/offset. Supply measurementTime with both a local time and an IANA timezone to explicitly correct them; ambiguous or nonexistent local times are rejected.',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ id: z.uuid() }) },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: UpdateBloodPressureEntryRequestSchema } },
          },
          responses: {
            '200': {
              description: 'Updated entry with its incremented version.',
              content: { 'application/json': { schema: BloodPressureEntrySchema } },
            },
            '400': problem('Malformed request or local measurement time.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '404': problem('The entry does not exist or is not owned by the current user.'),
            '409': {
              description: 'Version conflict. The proposal is not applied.',
              content: { 'application/json': { schema: VersionConflictResponseSchema } },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
          },
        },
        delete: {
          tags: ['diary'],
          operationId: 'deleteBloodPressureEntry',
          summary: 'Soft-delete an entry only if its version still matches',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ id: z.uuid() }) },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: DeleteBloodPressureEntryRequestSchema } },
          },
          responses: {
            '204': { description: 'Deleted, or already deleted by the matching retry.' },
            '400': problem('Malformed request.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '404': problem('The entry does not exist or is not owned by the current user.'),
            '409': {
              description: 'Version conflict. The deletion is not applied.',
              content: { 'application/json': { schema: VersionConflictResponseSchema } },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
          },
        },
      },
    },
  });
}

/** Stable serialisation used for the committed document and the drift check. */
export function serializeOpenApiDocument(): string {
  return `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
}
