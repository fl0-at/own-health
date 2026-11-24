import 'server-only';

import { DiaryServiceError } from '../diary/errors';
import { apiRoute } from './api-route';
import { jsonResponse, problemResponse } from './responses';

export function diaryApiRoute(
  route: string,
  handler: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return apiRoute(route, async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      if (!(error instanceof DiaryServiceError)) {
        throw error;
      }

      if (error.code === 'version_conflict' && error.current) {
        return jsonResponse(
          {
            code: error.code,
            message: 'This reading changed in another session. Review the current version.',
            current: error.current,
          },
          error.status,
        );
      }
      return problemResponse(error.code, error.status);
    }
  });
}
