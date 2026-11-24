import { API_V1_PATHS } from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getDb } from '@/server/db';
import { initializeBloodPressureTracker } from '@/server/diary/blood-pressure';
import { diaryApiRoute } from '@/server/http/diary-route';
import { hasTrustedOrigin } from '@/server/http/origin';
import { jsonResponse, problemResponse } from '@/server/http/responses';

export const PUT = diaryApiRoute(API_V1_PATHS.bloodPressureTracker, async (request) => {
  if (!hasTrustedOrigin(request)) {
    return problemResponse('forbidden_origin', 403);
  }
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }

  const tracker = await initializeBloodPressureTracker(getDb(), session.user.id);
  return jsonResponse({ tracker }, 200);
});
