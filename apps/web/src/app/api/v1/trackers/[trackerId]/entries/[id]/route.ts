import {
  API_V1_PATHS,
  BP_ENTRY_REQUEST_MAX_BYTES,
  EntryMutationSchema,
} from '@ownhealth/contracts';
import * as z from 'zod';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getDb } from '@/server/db';
import { getEntry, mutateEntry } from '@/server/diary/entries';
import { readJsonBody } from '@/server/http/body';
import { diaryApiRoute } from '@/server/http/diary-route';
import { methodNotAllowed } from '@/server/http/method-not-allowed';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';

const BODY_ERROR_STATUS = {
  unsupported_media_type: 415,
  payload_too_large: 413,
  invalid_request: 400,
} as const;
const ALLOWED_METHODS = ['GET', 'PUT', 'DELETE'] as const;
const ParamsSchema = z.strictObject({ trackerId: z.uuid(), id: z.uuid() });

function params(request: Request) {
  const parts = new URL(request.url).pathname.split('/');
  return ParamsSchema.safeParse({ trackerId: parts.at(-3), id: parts.at(-1) });
}

export const GET = diaryApiRoute(API_V1_PATHS.trackerEntry, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) return problemResponse('unauthenticated', 401);
  const parsed = params(request);
  if (!parsed.success) return problemResponse('invalid_request', 400);
  return jsonResponse(
    await getEntry(getDb(), session.user.id, parsed.data.trackerId, parsed.data.id),
    200,
  );
});

function mutation(operation: 'update' | 'delete') {
  return diaryApiRoute(API_V1_PATHS.trackerEntry, async (request) => {
    if (!hasTrustedOrigin(request)) return problemResponse('forbidden_origin', 403);
    const session = await getSession(authContextFromHeaders(request.headers));
    if (!session) return problemResponse('unauthenticated', 401);
    const parsed = params(request);
    if (!parsed.success) return problemResponse('invalid_request', 400);
    const body = await readJsonBody(request, BP_ENTRY_REQUEST_MAX_BYTES);
    if (!body.ok) return problemResponse(body.error, BODY_ERROR_STATUS[body.error]);
    const input = EntryMutationSchema.safeParse(body.value);
    if (
      !input.success ||
      input.data.operation !== operation ||
      input.data.entityId !== parsed.data.id
    ) {
      return problemResponse('invalid_request', 400);
    }
    const { result, replayed } = await mutateEntry(
      getDb(),
      session.user.id,
      parsed.data.trackerId,
      input.data,
    );
    return jsonResponse(result, 200, { headers: { 'Idempotent-Replayed': String(replayed) } });
  });
}

export const PUT = mutation('update');
export const DELETE = mutation('delete');
export const POST = methodNotAllowed(ALLOWED_METHODS);
export const PATCH = methodNotAllowed(ALLOWED_METHODS);
export const OPTIONS = methodNotAllowed(ALLOWED_METHODS);
