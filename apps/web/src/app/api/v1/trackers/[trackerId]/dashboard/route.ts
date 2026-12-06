import { API_V1_PATHS, DashboardQuerySchema } from '@ownhealth/contracts';
import * as z from 'zod';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getDb } from '@/server/db';
import { getTrackerDetail } from '@/server/diary/tracker-dashboard';
import { diaryApiRoute } from '@/server/http/diary-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { jsonResponse, problemResponse } from '@/server/http/responses';

const ALLOWED_METHODS = ['GET'] as const;

export const GET = diaryApiRoute(API_V1_PATHS.trackerDetail, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  const url = new URL(request.url);
  const id = z.uuid().safeParse(url.pathname.split('/').at(-2));
  const query = DashboardQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!id.success || !query.success) return problemResponse('invalid_request', 400);
  return jsonResponse(await getTrackerDetail(getDb(), session.user.id, id.data, query.data), 200);
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
