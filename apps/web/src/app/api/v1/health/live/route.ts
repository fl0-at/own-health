import { API_V1_PATHS, type HealthResponse } from '@ownhealth/contracts';
import { connection } from 'next/server';

import { apiRoute } from '@/server/http/api-route';
import { jsonResponse } from '@/server/http/responses';

export const GET = apiRoute(API_V1_PATHS.healthLive, async () => {
  // Answer at request time; never prerender this response at build time.
  await connection();
  const body: HealthResponse = { status: 'ok' };
  return jsonResponse(body, 200);
});
