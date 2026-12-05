import {
  API_V1_PATHS,
  BP_ENTRY_REQUEST_MAX_BYTES,
  TrackerMutationSchema,
} from '@ownhealth/contracts';
import * as z from 'zod';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getDb } from '@/server/db';
import { getTracker, mutateTracker } from '@/server/diary/trackers';
import { readJsonBody } from '@/server/http/body';
import { diaryApiRoute } from '@/server/http/diary-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';

const ALLOWED_METHODS = ['GET', 'PATCH'] as const;

const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;

export const GET = diaryApiRoute(API_V1_PATHS.tracker, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  const id = z.uuid().safeParse(new URL(request.url).pathname.split('/').at(-1));
  if (!id.success) return problemResponse('invalid_request', 400);
  return jsonResponse(await getTracker(getDb(), session.user.id, id.data), 200);
});

export const PATCH = diaryApiRoute(API_V1_PATHS.tracker, async (request) => {
  if (!hasTrustedOrigin(request)) return problemResponse('forbidden_origin', 403);
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  const id = z.uuid().safeParse(new URL(request.url).pathname.split('/').at(-1));
  if (!id.success) return problemResponse('invalid_request', 400);
  const body = await readJsonBody(request, BP_ENTRY_REQUEST_MAX_BYTES);
  if (!body.ok) return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  const input = TrackerMutationSchema.safeParse(body.value);
  if (!input.success || input.data.operation !== 'update' || input.data.entityId !== id.data) {
    return problemResponse('invalid_request', 400);
  }
  const { result, replayed } = await mutateTracker(getDb(), session.user.id, input.data);
  return jsonResponse(result, 200, { headers: { 'Idempotent-Replayed': String(replayed) } });
});

export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PUT = methodNotAllowed(ALLOWED_METHODS);
export const DELETE = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
