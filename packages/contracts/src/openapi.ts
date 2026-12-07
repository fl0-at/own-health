import { createDocument, type ZodOpenApiResponseObject } from 'zod-openapi';

import { LoginRequestSchema, LoginResponseSchema, SessionResponseSchema } from './auth';
import { DashboardQuerySchema } from './diary';
import {
  EntryMutationSchema,
  GenericEntryListQuerySchema,
  GenericEntryListResponseSchema,
  GenericEntrySchema,
  GenericTrackerSchema,
  GenericVersionConflictSchema,
  MutationResultSchema,
  TrackerListResponseSchema,
  TrackerMutationResultSchema,
  TrackerMutationSchema,
  TrackerVersionConflictSchema,
} from './entries';
import { HealthResponseSchema } from './health';
import { API_V1_PATHS, NO_STORE_CACHE_CONTROL } from './paths';
import { ProblemSchema } from './problem';
import {
  ProfileConflictSchema,
  ProfilePatchSchema,
  ProfileSchema,
  SettingsConflictSchema,
  SettingsPatchSchema,
  SettingsSchema,
} from './settings';
import { TrackerOverviewResponseSchema, TrackerDetailResponseSchema } from './tracker-dashboard';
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
      { name: 'diary', description: 'Trackers and typed entries' },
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
      [API_V1_PATHS.settings]: {
        get: {
          tags: ['auth'],
          operationId: 'getSettings',
          summary: 'Read owner settings',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          responses: {
            '200': {
              description: 'Settings.',
              content: { 'application/json': { schema: SettingsSchema } },
            },
            '401': problem('No valid session.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
        patch: {
          tags: ['auth'],
          operationId: 'patchSettings',
          summary: 'Update settings with optimistic concurrency',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: SettingsPatchSchema } },
          },
          responses: {
            '200': {
              description: 'Updated settings.',
              content: { 'application/json': { schema: SettingsSchema } },
            },
            '400': problem('Invalid request or time zone.'),
            '401': problem('No valid session.'),
            '403': problem('Untrusted origin.'),
            '409': {
              description: 'Settings changed or inference was already applied.',
              content: { 'application/json': { schema: SettingsConflictSchema } },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.profile]: {
        get: {
          tags: ['auth'],
          operationId: 'getProfile',
          summary: 'Read owner profile',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          responses: {
            '200': {
              description: 'Profile.',
              content: { 'application/json': { schema: ProfileSchema } },
            },
            '401': problem('No valid session.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
        patch: {
          tags: ['auth'],
          operationId: 'patchProfile',
          summary: 'Update profile with optimistic concurrency',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: ProfilePatchSchema } },
          },
          responses: {
            '200': {
              description: 'Updated profile.',
              content: { 'application/json': { schema: ProfileSchema } },
            },
            '400': problem('Invalid request or confirmation required.'),
            '401': problem('No valid session.'),
            '403': problem('Untrusted origin.'),
            '409': {
              description: 'Profile changed.',
              content: { 'application/json': { schema: ProfileConflictSchema } },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.trackerOverview]: {
        get: {
          tags: ['diary'],
          operationId: 'trackerOverview',
          summary: 'All active tracker summaries in one snapshot',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { query: DashboardQuerySchema },
          responses: {
            '200': {
              description: 'Owner-scoped summary-only overview.',
              content: { 'application/json': { schema: TrackerOverviewResponseSchema } },
            },
            '400': problem('Invalid range or time zone.'),
            '401': problem('No valid session.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
      [API_V1_PATHS.trackerDetail]: {
        get: {
          tags: ['diary'],
          operationId: 'trackerDetail',
          summary: 'Tracker summary and points in one snapshot',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: {
            path: z.strictObject({ trackerId: z.uuid() }),
            query: DashboardQuerySchema,
          },
          responses: {
            '200': {
              description: 'Owner-scoped detail; decimals and sums are exact strings.',
              content: { 'application/json': { schema: TrackerDetailResponseSchema } },
            },
            '400': problem('Invalid identifier, range or time zone.'),
            '401': problem('No valid session.'),
            '404': problem('Tracker missing or not owned.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
      },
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
            '405': problem('Method not allowed.'),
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
            '405': problem('Method not allowed.'),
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
            '405': problem('Method not allowed.'),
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
            '405': problem('Method not allowed.'),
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
            '405': problem('Method not allowed.'),
          },
        },
      },
      [API_V1_PATHS.trackers]: {
        get: {
          tags: ['diary'],
          operationId: 'listTrackers',
          summary: 'List the current owner’s trackers',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          responses: {
            '200': {
              description: 'Owner-scoped trackers.',
              content: { 'application/json': { schema: TrackerListResponseSchema } },
            },
            '401': problem('No valid browser session.'),
            '405': problem('Method not allowed.'),
            '500': problem('Unexpected server error.'),
          },
        },
        post: {
          tags: ['diary'],
          operationId: 'createTracker',
          summary: 'Create a tracker with client-generated identifiers',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: TrackerMutationSchema.options[0] } },
          },
          responses: {
            '201': {
              description: 'Original mutation result, including on replay.',
              content: { 'application/json': { schema: TrackerMutationResultSchema } },
            },
            '400': problem('Invalid request or configuration.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '409': problem('Tracker or mutation identifier reused.'),
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
          },
        },
      },
      [API_V1_PATHS.tracker]: {
        get: {
          tags: ['diary'],
          operationId: 'getTracker',
          summary: 'Get an owner-scoped tracker',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ trackerId: z.uuid() }) },
          responses: {
            '200': {
              description: 'Tracker configuration.',
              content: { 'application/json': { schema: GenericTrackerSchema } },
            },
            '400': problem('Invalid tracker identifier.'),
            '401': problem('No valid browser session.'),
            '404': problem('Tracker missing or not owned.'),
            '405': problem('Method not allowed.'),
          },
        },
        patch: {
          tags: ['diary'],
          operationId: 'updateTracker',
          summary: 'Update or archive a tracker using optimistic concurrency',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ trackerId: z.uuid() }) },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: TrackerMutationSchema.options[1] } },
          },
          responses: {
            '200': {
              description: 'Original mutation result, including on replay.',
              content: { 'application/json': { schema: TrackerMutationResultSchema } },
            },
            '400': problem('Invalid request or configuration.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '404': problem('Tracker missing or not owned.'),
            '409': {
              description: 'Version conflict or reused mutation identifier.',
              content: {
                'application/json': {
                  schema: z.union([TrackerVersionConflictSchema, ProblemSchema]),
                },
              },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
          },
        },
      },
      [API_V1_PATHS.entries]: {
        get: {
          tags: ['diary'],
          operationId: 'listEntries',
          summary: 'List the owner’s entries in stable newest-first pages',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { query: GenericEntryListQuerySchema },
          responses: {
            '200': {
              description: 'One page, ordered by measurement instant and identifier.',
              content: { 'application/json': { schema: GenericEntryListResponseSchema } },
            },
            '400': problem('Invalid query, timezone or date range.'),
            '401': problem('No valid browser session.'),
            '405': problem('Method not allowed.'),
          },
        },
      },
      [API_V1_PATHS.trackerEntries]: {
        post: {
          tags: ['diary'],
          operationId: 'createEntry',
          summary: 'Create a typed entry with client-generated identifiers',
          description:
            'The operation must be create. Retry the identical envelope with the same mutation ID.',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ trackerId: z.uuid() }) },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: EntryMutationSchema.options[0] } },
          },
          responses: {
            '201': {
              description:
                'Original mutation result, including on replay. Idempotent-Replayed indicates a replay.',
              content: { 'application/json': { schema: MutationResultSchema } },
            },
            '400': problem('Malformed request or local measurement time.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '404': problem('Tracker missing, archived or not owned.'),
            '409': problem('Entry or mutation identifier reused.'),
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
          },
        },
      },
      [API_V1_PATHS.trackerEntry]: {
        get: {
          tags: ['diary'],
          operationId: 'getEntry',
          summary: 'Read one entry owned by the current user',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ trackerId: z.uuid(), id: z.uuid() }) },
          responses: {
            '200': {
              description: 'The owned, non-deleted entry.',
              content: { 'application/json': { schema: GenericEntrySchema } },
            },
            '400': problem('Invalid entry identifier.'),
            '401': problem('No valid browser session.'),
            '404': problem('The entry does not exist or is not owned by the current user.'),
            '405': problem('Method not allowed.'),
          },
        },
        put: {
          tags: ['diary'],
          operationId: 'updateEntry',
          summary: 'Update an entry only if its version still matches',
          description:
            'Omit measurementTime to preserve the stored instant and original timezone/offset. Supply measurementTime with both a local time and an IANA timezone to explicitly correct them; ambiguous or nonexistent local times are rejected.',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ trackerId: z.uuid(), id: z.uuid() }) },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: EntryMutationSchema.options[1] } },
          },
          responses: {
            '200': {
              description: 'Original mutation result, including on replay.',
              content: { 'application/json': { schema: MutationResultSchema } },
            },
            '400': problem('Malformed request or local measurement time.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '404': problem('The entry does not exist or is not owned by the current user.'),
            '409': {
              description: 'Version conflict. The proposal is not applied.',
              content: { 'application/json': { schema: GenericVersionConflictSchema } },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
          },
        },
        delete: {
          tags: ['diary'],
          operationId: 'deleteEntry',
          summary: 'Soft-delete an entry only if its version still matches',
          security: [{ [SESSION_COOKIE_SECURITY]: [] }],
          requestParams: { path: z.strictObject({ trackerId: z.uuid(), id: z.uuid() }) },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: EntryMutationSchema.options[2] } },
          },
          responses: {
            '200': {
              description: 'Original deletion result, including on replay.',
              content: { 'application/json': { schema: MutationResultSchema } },
            },
            '400': problem('Malformed request.'),
            '401': problem('No valid browser session.'),
            '403': problem('Missing or untrusted Origin header.'),
            '404': problem('The entry does not exist or is not owned by the current user.'),
            '409': {
              description: 'Version conflict. The deletion is not applied.',
              content: { 'application/json': { schema: GenericVersionConflictSchema } },
            },
            '413': problem('Request body too large.'),
            '415': problem('Content-Type is not application/json.'),
            '405': problem('Method not allowed.'),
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
