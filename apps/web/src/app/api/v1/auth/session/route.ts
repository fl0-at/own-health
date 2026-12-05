import { API_V1_PATHS, type SessionResponse } from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { apiRoute } from '@/server/http/api-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { jsonResponse, problemResponse } from '@/server/http/responses';

const ALLOWED_METHODS = ['GET'] as const;

export const GET = apiRoute(API_V1_PATHS.authSession, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }
  const body: SessionResponse = {
    user: session.user,
    session: { expiresAt: session.expiresAt.toISOString() },
  };
  return jsonResponse(body, 200);
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
