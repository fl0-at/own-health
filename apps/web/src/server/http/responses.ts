import 'server-only';

import { NO_STORE_CACHE_CONTROL, type Problem, type ProblemCode } from '@ownhealth/contracts';

/**
 * Response helpers for /api/v1. Every response is explicitly non-cacheable;
 * nothing relies on framework or proxy caching defaults.
 */

const BASE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': NO_STORE_CACHE_CONTROL,
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
};

export interface ResponseExtras {
  readonly setCookies?: readonly string[];
  readonly headers?: Readonly<Record<string, string>>;
}

function buildHeaders(extras: ResponseExtras, contentType: string | null): Headers {
  const headers = new Headers(BASE_HEADERS);
  if (contentType) {
    headers.set('Content-Type', contentType);
  }
  for (const [name, value] of Object.entries(extras.headers ?? {})) {
    headers.set(name, value);
  }
  for (const cookie of extras.setCookies ?? []) {
    headers.append('Set-Cookie', cookie);
  }
  return headers;
}

export function jsonResponse(body: unknown, status: number, extras: ResponseExtras = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildHeaders(extras, 'application/json; charset=utf-8'),
  });
}

export function noContentResponse(extras: ResponseExtras = {}): Response {
  return new Response(null, { status: 204, headers: buildHeaders(extras, null) });
}

const PROBLEM_MESSAGES: Readonly<Record<ProblemCode, string>> = {
  invalid_request: 'The request is malformed.',
  unsupported_media_type: 'The request body must be application/json.',
  payload_too_large: 'The request body is too large.',
  unauthenticated: 'Authentication is required.',
  invalid_credentials: 'E-mail or password is incorrect.',
  forbidden_origin: 'The request origin is not allowed.',
  rate_limited: 'Too many attempts. Try again later.',
  not_found: 'The requested resource was not found.',
  tracker_not_initialized: 'The blood-pressure tracker is not initialized.',
  version_conflict: 'This reading changed in another session. Review the current version.',
  entry_id_conflict: 'This entry identifier was already used for different data.',
  mutation_id_conflict: 'This mutation identifier was already used for different data.',
  tracker_id_conflict: 'This tracker identifier or built-in tracker was already used.',
  unusual_value_confirmation_required:
    'This value is outside the configured bounds. Confirm it to save unchanged.',
  ambiguous_local_time: 'This local time occurs twice. Choose an unambiguous time.',
  nonexistent_local_time: 'This local time does not exist because of a clock change.',
  invalid_time_zone: 'The time zone is invalid or unsupported.',
  unsupported_locale: 'This language is not available.',
  date_range_too_large: 'The selected date range exceeds the supported limit.',
  internal_error: 'An unexpected error occurred.',
  service_unavailable: 'The service is temporarily unavailable.',
};

export function problemResponse(
  code: ProblemCode,
  status: number,
  extras: ResponseExtras = {},
): Response {
  const body: Problem = { code, message: PROBLEM_MESSAGES[code] };
  return jsonResponse(body, status, extras);
}
