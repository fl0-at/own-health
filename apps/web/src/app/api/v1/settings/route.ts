import { API_V1_PATHS, SettingsPatchSchema } from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getDb } from '@/server/db';
import { readJsonBody } from '@/server/http/body';
import { diaryApiRoute } from '@/server/http/diary-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';
import { getSettings, patchSettings } from '@/server/settings/settings';

const ALLOWED_METHODS = ['GET', 'PATCH'] as const;
const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;

export const GET = diaryApiRoute(API_V1_PATHS.settings, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  return jsonResponse(await getSettings(getDb(), session.user.id), 200);
});

export const PATCH = diaryApiRoute(API_V1_PATHS.settings, async (request) => {
  if (!hasTrustedOrigin(request)) return problemResponse('forbidden_origin', 403);
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  const body = await readJsonBody(request, 2048);
  if (!body.ok) return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  const input = SettingsPatchSchema.safeParse(body.value);
  if (!input.success) return problemResponse('invalid_request', 400);
  return jsonResponse(await patchSettings(getDb(), session.user.id, input.data), 200);
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
