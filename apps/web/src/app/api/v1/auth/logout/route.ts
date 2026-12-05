import { API_V1_PATHS } from '@ownhealth/contracts';

import { authContextFromHeaders, signOut } from '@/server/auth/session-service';
import { apiRoute } from '@/server/http/api-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { hasTrustedOrigin } from '@/server/http/origin';
import { noContentResponse, problemResponse } from '@/server/http/responses';
import { log } from '@/server/logging/logger';

const ROUTE = API_V1_PATHS.authLogout;
const ALLOWED_METHODS = ['POST'] as const;

export const POST = apiRoute(ROUTE, async (request) => {
  if (!hasTrustedOrigin(request)) {
    log('warn', 'auth.origin.rejected', { route: ROUTE });
    return problemResponse('forbidden_origin', 403);
  }

  const result = await signOut(authContextFromHeaders(request.headers));
  log('info', 'auth.logout', { route: ROUTE });
  return noContentResponse({ setCookies: result.setCookies });
});

export const GET = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
