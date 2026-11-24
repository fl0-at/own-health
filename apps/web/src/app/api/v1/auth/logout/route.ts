import { API_V1_PATHS } from '@ownhealth/contracts';

import { authContextFromHeaders, signOut } from '@/server/auth/session-service';
import { apiRoute } from '@/server/http/api-route';
import { hasTrustedOrigin } from '@/server/http/origin';
import { noContentResponse, problemResponse } from '@/server/http/responses';
import { log } from '@/server/logging/logger';

const ROUTE = API_V1_PATHS.authLogout;

export const POST = apiRoute(ROUTE, async (request) => {
  if (!hasTrustedOrigin(request)) {
    log('warn', 'auth.origin.rejected', { route: ROUTE });
    return problemResponse('forbidden_origin', 403);
  }

  const result = await signOut(authContextFromHeaders(request.headers));
  log('info', 'auth.logout', { route: ROUTE });
  return noContentResponse({ setCookies: result.setCookies });
});
