import 'server-only';

import { problemResponse } from './responses';

const METHOD_ORDER = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;

function normalizeAllowedMethods(methods: readonly string[]): string[] {
  const allowed = new Set(methods.map((method) => method.toUpperCase()));
  if (allowed.has('GET')) {
    allowed.add('HEAD');
  }
  return [...allowed].sort((a, b) => {
    const ai = METHOD_ORDER.indexOf(a as (typeof METHOD_ORDER)[number]);
    const bi = METHOD_ORDER.indexOf(b as (typeof METHOD_ORDER)[number]);
    if (ai === -1 || bi === -1) return a.localeCompare(b);
    return ai - bi;
  });
}

/**
 * Route handler for unsupported methods. Returns the standard Problem shape,
 * the no-store API headers and an Allow header listing supported methods.
 */
export function methodNotAllowed(methods: readonly string[]): (_request: Request) => Response {
  const allow = normalizeAllowedMethods(methods).join(', ');
  return () => problemResponse('invalid_request', 405, { headers: { Allow: allow } });
}
