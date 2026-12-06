import 'server-only';

import { DiaryServiceError } from '../diary/errors';
import { EntryVersionConflict } from '../diary/entries';
import { TrackerVersionConflict } from '../diary/trackers';
import { SettingsConflict } from '../settings/settings';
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
      if (error instanceof SettingsConflict) {
        return jsonResponse(
          {
            code: 'version_conflict',
            message: 'This document changed in another session. Review the current version.',
            current: error.current,
          },
          409,
        );
      }
      if (error instanceof TrackerVersionConflict) {
        return jsonResponse(
          {
            code: 'version_conflict',
            message: 'This tracker changed in another session. Review the current version.',
            current: error.current,
          },
          409,
        );
      }
      if (error instanceof EntryVersionConflict) {
        return jsonResponse(
          {
            code: 'version_conflict',
            message: 'This reading changed in another session. Review the current version.',
            current: error.current,
            deleted: error.current === null,
            currentVersion: error.currentVersion,
          },
          409,
        );
      }
      if (!(error instanceof DiaryServiceError)) {
        throw error;
      }

      return problemResponse(error.code, error.status);
    }
  });
}
