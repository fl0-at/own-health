import { API_V1_PATHS, GenericEntryListQuerySchema } from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { listEntries } from '@/server/diary/entries';
import { diaryApiRoute } from '@/server/http/diary-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { jsonResponse, problemResponse } from '@/server/http/responses';
import { getDb } from '@/server/db';

const ALLOWED_METHODS = ['GET'] as const;

export const GET = diaryApiRoute(API_V1_PATHS.entries, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }

  const query = GenericEntryListQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) {
    return problemResponse('invalid_request', 400);
  }

  const result = await listEntries(getDb(), session.user.id, query.data);
  return jsonResponse(result, 200);
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
