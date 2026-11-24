import { NextResponse, type NextRequest } from 'next/server';

import { SESSION_COOKIE_NAMES } from './session-cookie';

/**
 * Runs before document requests. It does two things:
 *
 * 1. Sets a per-request, nonce-based Content Security Policy.
 * 2. Answers requests that carry no session cookie at all with an HTTP
 *    redirect to the login page.
 *
 * (2) is a convenience, NOT the authorisation boundary. With Cache
 * Components, a check inside a page runs after the response has started, so
 * it cannot change the status code; this is the only place where a real HTTP
 * redirect is still possible. A cookie that is present but forged, expired or
 * revoked passes here and is rejected by the database lookup that every page
 * and every Route Handler performs. See docs/adr/0004.
 */

const PUBLIC_PATHS = new Set(['/login']);

function contentSecurityPolicy(nonce: string): string {
  const isDevelopment = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    // Development tooling needs eval and inline styles; production does not.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${isDevelopment ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDevelopment ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/**
 * Absolute URL of the login page. Next.js requires an absolute redirect
 * target here. It is built from the configured public origin, because behind
 * the TLS-terminating reverse proxy this process only sees plain HTTP and
 * must not derive the scheme from the incoming request.
 */
function loginUrl(request: NextRequest): URL {
  const origin = process.env['OWNHEALTH_ORIGIN'];
  if (origin) {
    try {
      return new URL('/login', origin);
    } catch {
      // Misconfiguration is reported by the server configuration check.
    }
  }
  const fallback = request.nextUrl.clone();
  fallback.pathname = '/login';
  fallback.search = '';
  return fallback;
}

export function proxy(request: NextRequest): NextResponse {
  const hasSessionCookie = SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));
  if (!hasSessionCookie && !PUBLIC_PATHS.has(request.nextUrl.pathname)) {
    const response = NextResponse.redirect(loginUrl(request), 307);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = contentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  // Next.js reads the nonce from this request header while rendering.
  requestHeaders.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Documents only: API responses set their own policy and static assets need none.
      source: '/((?!api/|_next/static|_next/image|favicon.ico).*)',
    },
  ],
};
