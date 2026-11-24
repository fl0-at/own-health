import { API_V1_PATHS, DashboardQuerySchema } from '@ownhealth/contracts';

import { authContextFromHeaders, getSession } from '@/server/auth/session-service';
import { getBloodPressureDashboard } from '@/server/diary/blood-pressure';
import { diaryApiRoute } from '@/server/http/diary-route';
import { jsonResponse, problemResponse } from '@/server/http/responses';
import { getDb } from '@/server/db';

export const GET = diaryApiRoute(API_V1_PATHS.bloodPressureDashboard, async (request) => {
  const session = await getSession(authContextFromHeaders(request.headers));
  if (!session) {
    return problemResponse('unauthenticated', 401);
  }

  const query = DashboardQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) {
    return problemResponse('invalid_request', 400);
  }

  const dashboard = await getBloodPressureDashboard(getDb(), session.user.id, query.data);
  return jsonResponse(dashboard, 200);
});
