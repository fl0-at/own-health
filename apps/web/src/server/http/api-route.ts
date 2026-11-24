import 'server-only';

import { unstable_rethrow } from 'next/navigation';

import { log } from '../logging/logger';
import { problemResponse } from './responses';

/**
 * Wraps a Route Handler so that an unexpected failure becomes a generic,
 * non-cacheable 500. Only the error class name is logged: messages and stacks
 * can contain user input.
 */
export function apiRoute(
  route: string,
  handler: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      // Next.js signals "this route needs a request" (and redirects) by
      // throwing. Those are control flow, not failures, and must propagate.
      unstable_rethrow(error);
      log('error', 'request.failed', {
        route,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      return problemResponse('internal_error', 500);
    }
  };
}
