import { API_V1_PATHS, type HealthResponse } from '@ownhealth/contracts';
import { connection } from 'next/server';

import { isDatabaseReady } from '@/server/health/readiness';
import { apiRoute } from '@/server/http/api-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { jsonResponse } from '@/server/http/responses';
import { log } from '@/server/logging/logger';

const ROUTE = API_V1_PATHS.healthReady;
const ALLOWED_METHODS = ['GET'] as const;

export const GET = apiRoute(ROUTE, async () => {
  await connection();
  const ready = await isDatabaseReady();
  if (!ready) {
    log('warn', 'health.not_ready', { route: ROUTE });
  }
  // The body never says why: no version, host, driver or error detail.
  const body: HealthResponse = { status: ready ? 'ok' : 'unavailable' };
  return jsonResponse(body, ready ? 200 : 503);
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
