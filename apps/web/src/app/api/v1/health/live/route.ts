import { API_V1_PATHS, type HealthResponse } from '@ownhealth/contracts';
import { connection } from 'next/server';

import { apiRoute } from '@/server/http/api-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { jsonResponse } from '@/server/http/responses';

const ALLOWED_METHODS = ['GET'] as const;

export const GET = apiRoute(API_V1_PATHS.healthLive, async () => {
  // Answer at request time; never prerender this response at build time.
  await connection();
  const body: HealthResponse = { status: 'ok' };
  return jsonResponse(body, 200);
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
