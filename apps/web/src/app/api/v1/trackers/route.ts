import {
  API_V1_PATHS,
  BP_ENTRY_REQUEST_MAX_BYTES,
  TrackerMutationSchema,
} from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getDb } from '@/server/db';
import { listTrackers } from '@/server/diary/entries';
import { mutateTracker } from '@/server/diary/trackers';
import { readJsonBody } from '@/server/http/body';
import { diaryApiRoute } from '@/server/http/diary-route';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';

export const GET = diaryApiRoute(API_V1_PATHS.trackers, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  return jsonResponse({ trackers: await listTrackers(getDb(), session.user.id) }, 200);
});

const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;

export const POST = diaryApiRoute(API_V1_PATHS.trackers, async (request) => {
  if (!hasTrustedOrigin(request)) return problemResponse('forbidden_origin', 403);
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  const body = await readJsonBody(request, BP_ENTRY_REQUEST_MAX_BYTES);
  if (!body.ok) return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  const input = TrackerMutationSchema.safeParse(body.value);
  if (!input.success || input.data.operation !== 'create')
    return problemResponse('invalid_request', 400);
  const { result, replayed } = await mutateTracker(getDb(), session.user.id, input.data);
  return jsonResponse(result, 201, { headers: { 'Idempotent-Replayed': String(replayed) } });
});
