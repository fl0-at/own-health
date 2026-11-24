import {
  API_V1_PATHS,
  BP_ENTRY_REQUEST_MAX_BYTES,
  CreateBloodPressureEntryRequestSchema,
  EntryListQuerySchema,
} from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { createBloodPressureEntry, listBloodPressureEntries } from '@/server/diary/blood-pressure';
import { diaryApiRoute } from '@/server/http/diary-route';
import { readJsonBody } from '@/server/http/body';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';
import { getDb } from '@/server/db';

const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;

export const GET = diaryApiRoute(API_V1_PATHS.entries, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }

  const query = EntryListQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) {
    return problemResponse('invalid_request', 400);
  }

  const result = await listBloodPressureEntries(getDb(), session.user.id, query.data);
  return jsonResponse(result, 200);
});

export const POST = diaryApiRoute(API_V1_PATHS.entries, async (request) => {
  if (!hasTrustedOrigin(request)) {
    return problemResponse('forbidden_origin', 403);
  }
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }

  const body = await readJsonBody(request, BP_ENTRY_REQUEST_MAX_BYTES);
  if (!body.ok) {
    return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  }
  const input = CreateBloodPressureEntryRequestSchema.safeParse(body.value);
  if (!input.success) {
    return problemResponse('invalid_request', 400);
  }

  const result = await createBloodPressureEntry(getDb(), session.user.id, input.data);
  return jsonResponse(result.entry, result.replayed ? 200 : 201);
});
