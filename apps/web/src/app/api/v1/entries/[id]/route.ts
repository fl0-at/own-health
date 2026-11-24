import {
  API_V1_PATHS,
  BP_ENTRY_REQUEST_MAX_BYTES,
  DeleteBloodPressureEntryRequestSchema,
  EntryIdParamsSchema,
  UpdateBloodPressureEntryRequestSchema,
} from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import {
  deleteBloodPressureEntry,
  getBloodPressureEntry,
  updateBloodPressureEntry,
} from '@/server/diary/blood-pressure';
import { diaryApiRoute } from '@/server/http/diary-route';
import { readJsonBody } from '@/server/http/body';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, noContentResponse, problemResponse } from '@/server/http/responses';
import { getDb } from '@/server/db';

const ROUTE = API_V1_PATHS.entry;
const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;

function entryIdFromRequest(request: Request): string | null {
  const id = new URL(request.url).pathname.split('/').at(-1);
  const parsed = EntryIdParamsSchema.safeParse({ id });
  return parsed.success ? parsed.data.id : null;
}

export const GET = diaryApiRoute(ROUTE, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }
  const id = entryIdFromRequest(request);
  if (!id) {
    return problemResponse('invalid_request', 400);
  }
  return jsonResponse(await getBloodPressureEntry(getDb(), session.user.id, id), 200);
});

export const PUT = diaryApiRoute(ROUTE, async (request) => {
  if (!hasTrustedOrigin(request)) {
    return problemResponse('forbidden_origin', 403);
  }
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }
  const id = entryIdFromRequest(request);
  if (!id) {
    return problemResponse('invalid_request', 400);
  }

  const body = await readJsonBody(request, BP_ENTRY_REQUEST_MAX_BYTES);
  if (!body.ok) {
    return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  }
  const input = UpdateBloodPressureEntryRequestSchema.safeParse(body.value);
  if (!input.success) {
    return problemResponse('invalid_request', 400);
  }

  return jsonResponse(
    await updateBloodPressureEntry(getDb(), session.user.id, id, input.data),
    200,
  );
});

export const DELETE = diaryApiRoute(ROUTE, async (request) => {
  if (!hasTrustedOrigin(request)) {
    return problemResponse('forbidden_origin', 403);
  }
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }
  const id = entryIdFromRequest(request);
  if (!id) {
    return problemResponse('invalid_request', 400);
  }

  const body = await readJsonBody(request, 1024);
  if (!body.ok) {
    return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
  }
  const input = DeleteBloodPressureEntryRequestSchema.safeParse(body.value);
  if (!input.success) {
    return problemResponse('invalid_request', 400);
  }

  await deleteBloodPressureEntry(getDb(), session.user.id, id, input.data);
  return noContentResponse();
});
