import { API_V1_PATHS, NO_STORE_CACHE_CONTROL, SessionResponseSchema } from '@ownhealth/contracts';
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

/**
 * Two different owners with two concurrent sessions. No response, whether
 * JSON or server-rendered HTML, may ever contain the other owner's identity,
 * and nothing may be served from a shared cache.
 */

let alice: TestAccount;
let bob: TestAccount;
let aliceSession: SignedIn;
let bobSession: SignedIn;

beforeAll(async () => {
  alice = await createTestAccount('alice');
  bob = await createTestAccount('bob');
  aliceSession = await signInAs(alice);
  bobSession = await signInAs(bob);
});

afterAll(async () => {
  await closeTestDb();
});

const ROUNDS = 25;

describe('isolation between two sessions', () => {
  it('returns each session its own identity under interleaved concurrent API requests', async () => {
    const calls = Array.from({ length: ROUNDS }, () => [
      request(API_V1_PATHS.authSession, { cookie: aliceSession.cookie }),
      request(API_V1_PATHS.authSession, { cookie: bobSession.cookie }),
      request(API_V1_PATHS.authSession),
    ]).flat();
    const responses = await Promise.all(calls);

    for (let index = 0; index < responses.length; index += 3) {
      const [forAlice, forBob, anonymous] = responses.slice(index, index + 3) as [
        Response,
        Response,
        Response,
      ];
      expect(forAlice.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
      expect(forBob.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);

      const aliceText = await forAlice.text();
      const bobText = await forBob.text();
      expect(SessionResponseSchema.parse(JSON.parse(aliceText)).user.id).toBe(alice.id);
      expect(SessionResponseSchema.parse(JSON.parse(bobText)).user.id).toBe(bob.id);
      expect(aliceText).not.toContain(bob.email);
      expect(bobText).not.toContain(alice.email);

      expect(anonymous.status).toBe(401);
      const anonymousText = await anonymous.text();
      expect(anonymousText).not.toContain(alice.email);
      expect(anonymousText).not.toContain(bob.email);
    }
  });

  it('renders each session its own page under interleaved concurrent page requests', async () => {
    const calls = Array.from({ length: ROUNDS }, () => [
      request('/', { cookie: aliceSession.cookie }),
      request('/', { cookie: bobSession.cookie }),
      request('/'),
    ]).flat();
    const responses = await Promise.all(calls);

    for (let index = 0; index < responses.length; index += 3) {
      const [forAlice, forBob, anonymous] = responses.slice(index, index + 3) as [
        Response,
        Response,
        Response,
      ];
      for (const response of [forAlice, forBob, anonymous]) {
        expect(response.headers.get('cache-control')).toContain('no-store');
        expect(response.headers.get('cache-control')).toContain('private');
      }

      const aliceHtml = await forAlice.text();
      const bobHtml = await forBob.text();
      expect(forAlice.status).toBe(200);
      expect(forBob.status).toBe(200);
      expect(aliceHtml).toContain(alice.email);
      expect(aliceHtml).not.toContain(bob.email);
      expect(aliceHtml).not.toContain(bob.name);
      expect(bobHtml).toContain(bob.email);
      expect(bobHtml).not.toContain(alice.email);
      expect(bobHtml).not.toContain(alice.name);

      expect(anonymous.status).toBe(307);
      const anonymousHtml = await anonymous.text();
      expect(anonymousHtml).not.toContain(alice.email);
      expect(anonymousHtml).not.toContain(bob.email);
    }
  });

  it("does not let one session revalidate against another session's response", async () => {
    const first = await request('/', { cookie: aliceSession.cookie });
    await first.text();
    const etag = first.headers.get('etag');

    // Replay Alice's validator with Bob's cookie, as a shared cache might.
    const replay = await request('/', {
      cookie: bobSession.cookie,
      headers: etag ? { 'if-none-match': etag } : {},
    });
    expect(replay.status).toBe(200);
    const html = await replay.text();
    expect(html).toContain(bob.email);
    expect(html).not.toContain(alice.email);
  });

  it('serves client-side navigation payloads per session and uncached', async () => {
    // The client router asks for a page as a React Server Component payload.
    // Next.js first redirects such a request to a URL with a `_rsc` marker.
    const navigate = async (cookie: string): Promise<Response> => {
      const headers = { rsc: '1' };
      const first = await request('/', { cookie, headers });
      expect(first.status).toBe(307);
      const location = first.headers.get('location') ?? '';
      expect(location.startsWith('/?_rsc')).toBe(true);
      return request(location, { cookie, headers });
    };
    const [forAlice, forBob] = await Promise.all([
      navigate(aliceSession.cookie),
      navigate(bobSession.cookie),
    ]);
    const alicePayload = await forAlice.text();
    const bobPayload = await forBob.text();

    for (const response of [forAlice, forBob]) {
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/x-component');
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.headers.get('cache-control')).toContain('private');
    }
    expect(alicePayload).toContain(alice.email);
    expect(alicePayload).not.toContain(bob.email);
    expect(bobPayload).toContain(bob.email);
    expect(bobPayload).not.toContain(alice.email);
  });

  it('ends only the session that logs out', async () => {
    const extra = await signInAs(alice);
    const response = await request(API_V1_PATHS.authLogout, {
      method: 'POST',
      cookie: extra.cookie,
      origin: origin(),
    });
    expect(response.status).toBe(204);
    expect((await request(API_V1_PATHS.authSession, { cookie: extra.cookie })).status).toBe(401);
    expect((await request(API_V1_PATHS.authSession, { cookie: aliceSession.cookie })).status).toBe(
      200,
    );
    expect((await request(API_V1_PATHS.authSession, { cookie: bobSession.cookie })).status).toBe(
      200,
    );
  });
});
