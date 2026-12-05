import {
  API_V1_PATHS,
  LoginResponseSchema,
  NO_STORE_CACHE_CONTROL,
  ProblemSchema,
  SessionResponseSchema,
} from '@ownhealth/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  closeTestDb,
  createTestAccount,
  login,
  origin,
  parseSetCookies,
  request,
  signInAs,
  testDb,
  uniqueClientIp,
  type TestAccount,
} from '../support/app';
import {
  SESSION_COOKIE_NAME,
  streamedRedirectMarker,
  TEST_PASSWORD_MARKER,
} from '../support/constants';

let account: TestAccount;

beforeAll(async () => {
  account = await createTestAccount('auth');
});

afterAll(async () => {
  await closeTestDb();
});

describe('POST /api/v1/auth/login', () => {
  it('signs in and sets an opaque, HttpOnly, Secure, SameSite session cookie', async () => {
    const response = await login({ email: account.email, password: account.password });

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');

    const cookies = parseSetCookies(response);
    expect(cookies.map((cookie) => cookie.name)).toEqual([SESSION_COOKIE_NAME]);
    const [cookie] = cookies;
    expect(cookie?.attributes.has('httponly')).toBe(true);
    expect(cookie?.attributes.has('secure')).toBe(true);
    expect(cookie?.attributes.get('samesite')?.toLowerCase()).toBe('lax');
    expect(cookie?.attributes.get('path')).toBe('/');
    // Host-only cookie: no Domain attribute.
    expect(cookie?.attributes.has('domain')).toBe(false);
    expect(Number(cookie?.attributes.get('max-age'))).toBe(60 * 60 * 24 * 7);

    const text = await response.text();
    const body = LoginResponseSchema.parse(JSON.parse(text));
    expect(body.user).toEqual({ id: account.id, email: account.email, name: account.name });

    // The session identifier travels only in the cookie, never in the body.
    const token = decodeURIComponent(cookie?.value ?? '').split('.')[0] ?? '';
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(text).not.toContain(token);
    expect(text).not.toContain('token');
  });

  it('stores the session server-side', async () => {
    const { token } = await signInAs(account);
    const sessionToken = decodeURIComponent(token.value).split('.')[0] ?? '';
    const row = await testDb().session.findUnique({ where: { token: sessionToken } });
    expect(row?.userId).toBe(account.id);
    expect(row?.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('treats the e-mail address case-insensitively', async () => {
    const response = await login({
      email: account.email.toUpperCase(),
      password: account.password,
    });
    expect(response.status).toBe(200);
  });

  it('answers a wrong password and an unknown e-mail identically', async () => {
    const wrongPassword = await login({
      email: account.email,
      password: `${TEST_PASSWORD_MARKER}wrong-password`,
    });
    const unknownEmail = await login({
      email: 'nobody@example.test',
      password: `${TEST_PASSWORD_MARKER}wrong-password`,
    });

    for (const response of [wrongPassword, unknownEmail]) {
      expect(response.status).toBe(401);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    }
    const first = ProblemSchema.parse(await wrongPassword.json());
    const second = ProblemSchema.parse(await unknownEmail.json());
    expect(first).toEqual(second);
    expect(first.code).toBe('invalid_credentials');
  });

  it('rate limits repeated attempts from one address without affecting others', async () => {
    const attacker = uniqueClientIp();
    const attempt = (clientIp: string) =>
      login({ email: account.email, password: `${TEST_PASSWORD_MARKER}guess` }, { clientIp });

    for (let index = 0; index < 5; index += 1) {
      expect((await attempt(attacker)).status).toBe(401);
    }
    const limited = await attempt(attacker);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(ProblemSchema.parse(await limited.json()).code).toBe('rate_limited');

    // Even the correct password is refused while the address is limited ...
    const correctButLimited = await login(
      { email: account.email, password: account.password },
      { clientIp: attacker },
    );
    expect(correctButLimited.status).toBe(429);
    // ... and another address is not affected.
    expect((await attempt(uniqueClientIp())).status).toBe(401);
  });

  it('only accepts POST', async () => {
    const response = await request(API_V1_PATHS.authLogin);
    expect(response.status).toBe(405);
    expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    expect(response.headers.get('allow')).toBe('POST');
    expect(ProblemSchema.parse(await response.json()).code).toBe('invalid_request');
  });
});

describe('GET /api/v1/auth/session', () => {
  it('returns the signed-in user for a valid session', async () => {
    const { cookie } = await signInAs(account);
    const response = await request(API_V1_PATHS.authSession, { cookie });

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    const body = SessionResponseSchema.parse(await response.json());
    expect(body.user).toEqual({ id: account.id, email: account.email, name: account.name });
    expect(new Date(body.session.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects requests without a session', async () => {
    const response = await request(API_V1_PATHS.authSession);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    expect(ProblemSchema.parse(await response.json()).code).toBe('unauthenticated');
  });

  it.each([
    ['a made-up cookie', () => `${SESSION_COOKIE_NAME}=not-a-session.not-a-signature`],
    ['an unsigned token', (cookie: string) => cookie.split('.')[0] ?? ''],
    [
      'a tampered signature',
      (cookie: string) => `${cookie.slice(0, -4)}${cookie.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`,
    ],
  ])('rejects %s', async (_label, forge) => {
    const { cookie } = await signInAs(account);
    const response = await request(API_V1_PATHS.authSession, { cookie: forge(cookie) });
    expect(response.status).toBe(401);
  });

  it('rejects an expired session', async () => {
    const { cookie, token } = await signInAs(account);
    const sessionToken = decodeURIComponent(token.value).split('.')[0] ?? '';
    await testDb().session.update({
      where: { token: sessionToken },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const response = await request(API_V1_PATHS.authSession, { cookie });
    expect(response.status).toBe(401);
  });

  it('rejects a session immediately after it is revoked in the database', async () => {
    const { cookie, token } = await signInAs(account);
    expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(200);

    const sessionToken = decodeURIComponent(token.value).split('.')[0] ?? '';
    await testDb().session.delete({ where: { token: sessionToken } });

    expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(401);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('revokes the session server-side and clears the cookie', async () => {
    const { cookie, token } = await signInAs(account);
    const sessionToken = decodeURIComponent(token.value).split('.')[0] ?? '';
    const other = await signInAs(account);

    const response = await request(API_V1_PATHS.authLogout, {
      method: 'POST',
      cookie,
      origin: origin(),
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    expect(await response.text()).toBe('');

    const cleared = parseSetCookies(response).find((item) => item.name === SESSION_COOKIE_NAME);
    expect(cleared?.value).toBe('');
    expect(cleared?.attributes.get('max-age')).toBe('0');

    // The old cookie is useless even if a client keeps sending it.
    expect(await testDb().session.findUnique({ where: { token: sessionToken } })).toBeNull();
    expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(401);
    const page = await (await request('/', { cookie })).text();
    expect(page).toContain(streamedRedirectMarker('/login'));
    expect(page).not.toContain(account.email);

    // Logging out one session does not end the user's other session.
    expect((await request(API_V1_PATHS.authSession, { cookie: other.cookie })).status).toBe(200);
  });

  it('is idempotent without a session', async () => {
    const response = await request(API_V1_PATHS.authLogout, { method: 'POST', origin: origin() });
    expect(response.status).toBe(204);
  });
});

describe('registration', () => {
  it.each([
    '/api/v1/auth/register',
    '/api/v1/auth/sign-up',
    '/api/v1/auth/sign-up/email',
    '/api/auth/sign-up/email',
    '/api/auth/sign-in/email',
    '/internal/auth/sign-up/email',
    '/internal/auth/sign-in/email',
    '/internal/auth/get-session',
  ])('has no endpoint at %s', async (path) => {
    const email = 'intruder@example.test';
    // Sent with a valid session so that the request reaches routing instead
    // of being redirected to the login page.
    const { cookie } = await signInAs(account);
    const response = await request(path, {
      method: 'POST',
      cookie,
      origin: origin(),
      json: { email, name: 'Intruder', password: `${TEST_PASSWORD_MARKER}intruder-password` },
    });
    expect(response.status).toBe(404);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await testDb().user.findUnique({ where: { email } })).toBeNull();
  });
});
