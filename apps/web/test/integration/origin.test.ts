import { API_V1_PATHS, LOGIN_REQUEST_MAX_BYTES, ProblemSchema } from '@ownhealth/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  closeTestDb,
  createTestAccount,
  origin,
  request,
  signInAs,
  type TestAccount,
} from '../support/app';

let account: TestAccount;

beforeAll(async () => {
  account = await createTestAccount('origin');
});

afterAll(async () => {
  await closeTestDb();
});

const FOREIGN_ORIGINS: [string, Record<string, string>][] = [
  ['no Origin header', {}],
  ['a foreign origin', { origin: 'https://evil.example' }],
  ['a look-alike origin', { origin: 'https://ownhealth.test.evil.example' }],
  ['the same host over http', { origin: 'http://ownhealth.test' }],
  ['the same host on another port', { origin: 'https://ownhealth.test:8443' }],
  ['an opaque origin', { origin: 'null' }],
];

describe('Origin validation on state-changing requests', () => {
  it.each(FOREIGN_ORIGINS)(
    'rejects login with %s, even with correct credentials',
    async (_label, headers) => {
      const response = await request(API_V1_PATHS.authLogin, {
        method: 'POST',
        headers,
        json: { email: account.email, password: account.password },
      });
      expect(response.status).toBe(403);
      expect(ProblemSchema.parse(await response.json()).code).toBe('forbidden_origin');
      expect(response.headers.getSetCookie()).toEqual([]);
    },
  );

  it('rejects login when Fetch Metadata says the request is cross-site', async () => {
    const response = await request(API_V1_PATHS.authLogin, {
      method: 'POST',
      origin: origin(),
      headers: { 'sec-fetch-site': 'cross-site' },
      json: { email: account.email, password: account.password },
    });
    expect(response.status).toBe(403);
  });

  it('accepts login from the application origin with same-origin Fetch Metadata', async () => {
    const response = await request(API_V1_PATHS.authLogin, {
      method: 'POST',
      origin: origin(),
      headers: { 'sec-fetch-site': 'same-origin' },
      json: { email: account.email, password: account.password },
    });
    expect(response.status).toBe(200);
  });

  it.each(FOREIGN_ORIGINS)(
    'rejects logout with %s and keeps the session alive',
    async (_label, headers) => {
      const { cookie } = await signInAs(account);
      const response = await request(API_V1_PATHS.authLogout, { method: 'POST', cookie, headers });
      expect(response.status).toBe(403);
      expect(response.headers.getSetCookie()).toEqual([]);
      // A forged cross-site logout must not end the victim's session.
      expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(200);
    },
  );
});

describe('request body validation on login', () => {
  const post = (init: { body: string; contentType?: string }) =>
    request(API_V1_PATHS.authLogin, {
      method: 'POST',
      origin: origin(),
      body: init.body,
      ...(init.contentType ? { headers: { 'content-type': init.contentType } } : {}),
    });

  it('rejects a form-encoded body (a "simple" cross-site request cannot be JSON)', async () => {
    const response = await post({
      body: `email=${encodeURIComponent(account.email)}&password=${encodeURIComponent(account.password)}`,
      contentType: 'application/x-www-form-urlencoded',
    });
    expect(response.status).toBe(415);
    expect(ProblemSchema.parse(await response.json()).code).toBe('unsupported_media_type');
  });

  it('rejects text/plain carrying JSON', async () => {
    const response = await post({
      body: JSON.stringify({ email: account.email, password: account.password }),
      contentType: 'text/plain',
    });
    expect(response.status).toBe(415);
  });

  it('rejects malformed JSON', async () => {
    const response = await post({ body: '{"email":', contentType: 'application/json' });
    expect(response.status).toBe(400);
    expect(ProblemSchema.parse(await response.json()).code).toBe('invalid_request');
  });

  it('rejects unknown properties', async () => {
    const response = await post({
      body: JSON.stringify({
        email: account.email,
        password: account.password,
        callbackURL: 'https://evil.example',
      }),
      contentType: 'application/json',
    });
    expect(response.status).toBe(400);
  });

  it('rejects an oversized body', async () => {
    const response = await post({
      body: JSON.stringify({ email: account.email, password: 'x'.repeat(LOGIN_REQUEST_MAX_BYTES) }),
      contentType: 'application/json',
    });
    expect(response.status).toBe(413);
    expect(ProblemSchema.parse(await response.json()).code).toBe('payload_too_large');
  });
});
