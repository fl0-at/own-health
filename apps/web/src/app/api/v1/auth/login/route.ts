import {
  API_V1_PATHS,
  LOGIN_REQUEST_MAX_BYTES,
  LoginRequestSchema,
  type LoginResponse,
} from '@ownhealth/contracts';

import { localeCookie } from '@/locale-cookie';
import { authContextFromHeaders, signIn } from '@/server/auth/session-service';
import { getServerConfig } from '@/server/config/env';
import { getDb } from '@/server/db';
import { getCatalogueRegistry } from '@/server/i18n/catalogues';
import { apiRoute } from '@/server/http/api-route';
import { readJsonBody } from '@/server/http/body';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';
import { log } from '@/server/logging/logger';
import { inferSettingsOnLogin } from '@/server/settings/settings';

const ROUTE = API_V1_PATHS.authLogin;
const ALLOWED_METHODS = ['POST'] as const;

const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;

export const POST = apiRoute(ROUTE, async (request) => {
  if (!hasTrustedOrigin(request)) {
    log('warn', 'auth.origin.rejected', { route: ROUTE });
    return problemResponse('forbidden_origin', 403);
  }

  const body = await readJsonBody(request, LOGIN_REQUEST_MAX_BYTES);
  if (!body.ok) {
    return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  }
  const credentials = LoginRequestSchema.safeParse(body.value);
  if (!credentials.success) {
    return problemResponse('invalid_request', 400);
  }

  const result = await signIn(credentials.data, authContextFromHeaders(request.headers));
  switch (result.kind) {
    case 'signed_in': {
      const language = await inferSettingsOnLogin(
        getDb(),
        result.user.id,
        request.headers.get('accept-language'),
      );
      log('info', 'auth.login.succeeded', { route: ROUTE });
      const responseBody: LoginResponse = { user: result.user };
      // A language chosen in Settings also applies to this device's signed-out pages.
      const chosen =
        language?.localeSource === 'user' &&
        getCatalogueRegistry().info(language.locale) !== undefined;
      return jsonResponse(responseBody, 200, {
        setCookies: chosen
          ? [
              ...result.setCookies,
              localeCookie(language.locale, getServerConfig().origin.startsWith('https://')),
            ]
          : result.setCookies,
      });
    }
    case 'invalid_credentials':
      log('warn', 'auth.login.rejected', { route: ROUTE });
      return problemResponse('invalid_credentials', 401);
    case 'rate_limited':
      log('warn', 'auth.login.rate_limited', { route: ROUTE });
      return problemResponse('rate_limited', 429, {
        headers: { 'Retry-After': String(result.retryAfterSeconds) },
      });
    case 'failed':
      log('error', 'request.failed', { route: ROUTE, status: result.status });
      return problemResponse('internal_error', 500);
  }
});

export const GET = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
