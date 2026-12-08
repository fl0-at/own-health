import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  closeTestDb,
  createTestAccount,
  origin,
  request,
  signInAs,
  type SignedIn,
  type TestAccount,
} from '../support/app';
import { SESSION_COOKIE_NAME, streamedRedirectMarker } from '../support/constants';

let account: TestAccount;
let session: SignedIn;

beforeAll(async () => {
  account = await createTestAccount('pages');
  session = await signInAs(account);
});

afterAll(async () => {
  await closeTestDb();
});

function expectNotCacheable(response: Response): void {
  const cacheControl = response.headers.get('cache-control') ?? '';
  expect(cacheControl).toContain('no-store');
  expect(cacheControl).toContain('private');
  expect(cacheControl).not.toContain('public');
  expect(cacheControl).not.toContain('s-maxage');
}

function nonceOf(response: Response): string {
  const policy = response.headers.get('content-security-policy') ?? '';
  return /'nonce-([^']+)'/.exec(policy)?.[1] ?? '';
}

describe('unauthenticated access to pages', () => {
  it('answers a request without a session cookie with an HTTP redirect to the login page', async () => {
    const response = await request('/');
    expect(response.status).toBe(307);
    // Always the configured public origin, never derived from the request:
    // behind the TLS-terminating proxy the application only sees plain HTTP.
    expect(response.headers.get('location')).toBe(`${origin()}/login`);
    expectNotCacheable(response);
    expect(await response.text()).not.toContain(account.email);
  });

  it('ignores a forged Host header when redirecting', async () => {
    const response = await request('/', { headers: { 'x-forwarded-host': 'evil.example' } });
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${origin()}/login`);
  });

  it.each([
    ['a forged cookie', () => `${SESSION_COOKIE_NAME}=forged.value`],
    [
      'a syntactically valid but unknown token',
      // Always a different first character, so the token never equals the real one.
      (cookie: string) =>
        cookie.replace(/=(.)/, (_match, first: string) => `=${first === 'x' ? 'y' : 'x'}`),
    ],
  ])(
    'renders nothing protected for %s and sends the client to the login page',
    async (_label, forge) => {
      // The cookie is present, so the proxy lets the request through; the
      // database lookup in the page is what rejects it.
      const response = await request('/', { cookie: forge(session.cookie) });
      expectNotCacheable(response);
      const html = await response.text();
      expect(html).toContain(streamedRedirectMarker('/login'));
      expect(html).not.toContain(account.email);
      expect(html).not.toContain(account.name);
      // The page carries the public message catalogue, so the check targets rendered markup.
      expect(html).not.toContain('signed-in-email');
    },
  );

  it('redirects a client-side navigation request without a session cookie', async () => {
    const response = await request('/', { headers: { rsc: '1' } });
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${origin()}/login`);
  });

  it('does not reveal which pages exist', async () => {
    const response = await request('/definitely-not-a-page');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${origin()}/login`);
  });
});

describe('login page', () => {
  it('renders without a session and cannot be cached', async () => {
    const response = await request('/login');
    expect(response.status).toBe(200);
    expectNotCacheable(response);
    const html = await response.text();
    expect(html).toContain('OwnHealth');
    expect(html).toContain('Your health. Your data.');
    expect(html).toContain('current-password');
  });

  it('sends a signed-in user to the start page', async () => {
    const response = await request('/login', { cookie: session.cookie });
    expectNotCacheable(response);
    const html = await response.text();
    expect(html).toContain(streamedRedirectMarker('/'));
    // The page carries the public message catalogue, so the check targets the rendered form.
    expect(html).not.toContain('current-password');
  });

  it('sends a strict, nonce-based Content Security Policy that differs per request', async () => {
    const first = await request('/login');
    const second = await request('/login');
    const policy = first.headers.get('content-security-policy') ?? '';

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("'strict-dynamic'");
    expect(policy).not.toContain('unsafe-inline');
    expect(policy).not.toContain('unsafe-eval');

    const nonce = nonceOf(first);
    expect(nonce.length).toBeGreaterThanOrEqual(16);
    expect(nonceOf(second)).not.toBe(nonce);

    // Every script element carries this request's nonce.
    const html = await first.text();
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(script).toContain(`nonce="${nonce}"`);
    }
  });

  it('sends security headers and does not advertise the framework', async () => {
    const response = await request('/login');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('referrer-policy')).toBe('same-origin');
    expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(response.headers.get('x-powered-by')).toBeNull();
  });

  it('references no third-party origin (no CDN, remote font or analytics)', async () => {
    const html = await (await request('/login')).text();
    const absoluteUrls = html.match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^"'\s<>)]*/gi) ?? [];
    expect(absoluteUrls).toEqual([]);
  });
});

describe('authenticated landing page', () => {
  it('renders the signed-in identity and cannot be cached', async () => {
    const response = await request('/', { cookie: session.cookie });
    expect(response.status).toBe(200);
    expectNotCacheable(response);
    const html = await response.text();
    expect(html).toContain(account.email);
    expect(html).toContain(account.name);
    expect(html).toContain('signed-in-email');
    expect(html).toContain('Add a blood-pressure reading');
  });

  it('never puts the session identifier into the document', async () => {
    const html = await (await request('/', { cookie: session.cookie })).text();
    const token = decodeURIComponent(session.token.value).split('.')[0] ?? 'missing';
    expect(html).not.toContain(token);
    expect(html).not.toContain(session.token.value);
  });
});

describe('history page', () => {
  it('redirects without a session', async () => {
    const response = await request('/history');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${origin()}/login`);
  });

  it('renders nothing protected for a forged session', async () => {
    const response = await request('/history', {
      cookie: `${SESSION_COOKIE_NAME}=forged.value`,
    });
    expectNotCacheable(response);
    const html = await response.text();
    expect(html).toContain(streamedRedirectMarker('/login'));
    expect(html).not.toContain(account.email);
  });

  it('renders for the signed-in user and cannot be cached', async () => {
    const response = await request('/history', { cookie: session.cookie });
    expect(response.status).toBe(200);
    expectNotCacheable(response);
    const html = await response.text();
    expect(html).toContain('<title>History · OwnHealth</title>');
    expect(html).toContain(account.email);
  });
});

describe('theme preference', () => {
  function htmlTag(html: string): string {
    return /<html[^>]*>/.exec(html)?.[0] ?? '';
  }

  it('follows the system preference when no choice is stored', async () => {
    const html = await (await request('/login')).text();
    expect(htmlTag(html)).not.toContain('data-theme');
  });

  it.each(['dark', 'light'])('server-renders a stored %s choice', async (theme) => {
    const response = await request('/login', { cookie: `ownhealth-theme=${theme}` });
    expectNotCacheable(response);
    expect(htmlTag(await response.text())).toContain(`data-theme="${theme}"`);
  });

  it('applies the stored choice on authenticated pages too', async () => {
    const html = await (
      await request('/', { cookie: `${session.cookie}; ownhealth-theme=light` })
    ).text();
    expect(htmlTag(html)).toContain('data-theme="light"');
  });

  it.each(['system', 'blue', '"><script>', ''])(
    'ignores an unrecognised value %j',
    async (value) => {
      const response = await request('/login', {
        cookie: `ownhealth-theme=${encodeURIComponent(value)}`,
      });
      expect(response.status).toBe(200);
      expect(htmlTag(await response.text())).not.toContain('data-theme');
    },
  );
});

describe('unknown pages', () => {
  it('answers 404 to a signed-in user', async () => {
    const response = await request('/definitely-not-a-page', { cookie: session.cookie });
    expect(response.status).toBe(404);
    expectNotCacheable(response);
  });
});
