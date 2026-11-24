import 'server-only';

import { getServerConfig } from '../config/env';

/**
 * CSRF defence for state-changing requests authenticated by the session
 * cookie: the request must carry an `Origin` header that equals the
 * configured application origin exactly.
 *
 * Browsers attach `Origin` to every POST and scripts cannot forge it, so a
 * missing header is rejected as well. Clients that are not browsers (the
 * future mobile app) will not use cookie authentication and get their own
 * guard.
 */
export function hasTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null || origin !== getServerConfig().origin) {
    return false;
  }
  // Defence in depth for browsers that send Fetch Metadata.
  const fetchSite = request.headers.get('sec-fetch-site');
  return fetchSite === null || fetchSite === 'same-origin';
}
