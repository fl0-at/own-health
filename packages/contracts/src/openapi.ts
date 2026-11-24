import { createDocument, type ZodOpenApiResponseObject } from 'zod-openapi';

import { LoginRequestSchema, LoginResponseSchema, SessionResponseSchema } from './auth';
import { HealthResponseSchema } from './health';
import { API_V1_PATHS, NO_STORE_CACHE_CONTROL } from './paths';
import { ProblemSchema } from './problem';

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
    },
  });
}

/** Stable serialisation used for the committed document and the drift check. */
export function serializeOpenApiDocument(): string {
  return `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
}
