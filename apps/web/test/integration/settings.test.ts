import { NO_STORE_CACHE_CONTROL, ProfileSchema, SettingsSchema } from '@ownhealth/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  closeTestDb,
  createTestAccount,
  origin,
  request,
  signInAs,
  testDb,
  type SignedIn,
} from '../support/app';

let owner: SignedIn;
let other: SignedIn;
let ownerId: string;

beforeAll(async () => {
  const account = await createTestAccount('settings-owner');
  ownerId = account.id;
  owner = await signInAs(account);
  other = await signInAs(await createTestAccount('settings-other'));
});

afterAll(async () => {
  await closeTestDb();
});

describe('settings and profile', () => {
  it('infers once on concurrent logins and preserves a later user choice', async () => {
    const account = await createTestAccount('settings-login');
    const login = (language: string) =>
      request('/api/v1/auth/login', {
        method: 'POST',
        origin: origin(),
        headers: { 'accept-language': language },
        json: { email: account.email, password: account.password },
      });
    const responses = await Promise.all([login('en-US,en;q=0.9'), login('en-US,en;q=0.9')]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(
      await testDb().userSettings.findUniqueOrThrow({ where: { ownerId: account.id } }),
    ).toMatchObject({ version: 2, unitsSource: 'inferred', weightUnit: 'lb', heightUnit: 'ft_in' });
    await testDb().userSettings.update({
      where: { ownerId: account.id },
      data: { unitsSource: 'user', weightUnit: 'kg', heightUnit: 'cm', version: 3 },
    });
    expect((await login('en-US')).status).toBe(200);
    expect(
      await testDb().userSettings.findUniqueOrThrow({ where: { ownerId: account.id } }),
    ).toMatchObject({ version: 3, unitsSource: 'user', weightUnit: 'kg', heightUnit: 'cm' });
  });

  it('provisions separate owner-scoped documents and does not cache them', async () => {
    for (const path of ['/api/v1/settings', '/api/v1/profile']) {
      expect((await request(path)).status).toBe(401);
      const response = await request(path, { cookie: owner.cookie });
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
      const body = await response.json();
      if (path.endsWith('settings')) {
        expect(SettingsSchema.parse(body)).toMatchObject({
          version: 2,
          timeZone: 'Europe/Vienna',
          unitsSource: 'inferred',
        });
      } else {
        expect(ProfileSchema.parse(body)).toMatchObject({ version: 1, heightCm: null, sex: null });
      }
    }
  });

  it('allows exactly one simultaneous inference and never overrides a user choice', async () => {
    await testDb().userSettings.update({
      where: { ownerId },
      data: { version: 1, unitsSource: 'default' },
    });
    const update = {
      mode: 'infer',
      baseVersion: 1,
      schemaVersion: 1,
      changes: { weightUnit: 'lb', heightUnit: 'ft_in' },
    };
    const send = (json: unknown) =>
      request('/api/v1/settings', {
        method: 'PATCH',
        cookie: owner.cookie,
        origin: origin(),
        json,
      });
    const pair = await Promise.all([send(update), send(update)]);
    expect(pair.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = pair.find((response) => response.status === 200);
    if (!winner) throw new Error('No inference winner.');
    expect(SettingsSchema.parse(await winner.json())).toMatchObject({
      version: 2,
      unitsSource: 'inferred',
    });
    expect(
      (
        await send({
          mode: 'user',
          schemaVersion: 1,
          baseVersion: 2,
          changes: { weightUnit: 'kg', heightUnit: 'cm' },
        })
      ).status,
    ).toBe(200);
    const stale = await send({ ...update, baseVersion: 3 });
    expect(stale.status).toBe(409);
    expect((await stale.json()).current).toMatchObject({
      version: 3,
      weightUnit: 'kg',
      unitsSource: 'user',
    });
    expect(
      SettingsSchema.parse(
        await (await request('/api/v1/settings', { cookie: other.cookie })).json(),
      ),
    ).toMatchObject({ version: 2, unitsSource: 'inferred' });
  });

  it('validates, saves, conflicts and clears private profile data', async () => {
    const send = (json: unknown) =>
      request('/api/v1/profile', { method: 'PATCH', cookie: owner.cookie, origin: origin(), json });
    const changes = { heightCm: '171.45', sex: 'prefer_not_to_say' };
    const saved = await send({ schemaVersion: 1, baseVersion: 1, changes });
    expect(saved.status).toBe(200);
    expect(ProfileSchema.parse(await saved.json())).toMatchObject({ version: 2, ...changes });
    expect((await send({ schemaVersion: 1, baseVersion: 1, changes })).status).toBe(409);
    expect(
      (await send({ schemaVersion: 1, baseVersion: 2, changes: { heightCm: '300' } })).status,
    ).toBe(400);
    const confirmed = await send({
      schemaVersion: 1,
      baseVersion: 2,
      changes: { heightCm: '300' },
      confirmUnusualValue: true,
    });
    expect(confirmed.status).toBe(200);
    expect(
      (
        await send({
          schemaVersion: 1,
          baseVersion: 3,
          changes: { heightCm: null, sex: null },
        })
      ).status,
    ).toBe(200);
    expect(
      ProfileSchema.parse(
        await (await request('/api/v1/profile', { cookie: other.cookie })).json(),
      ),
    ).toMatchObject({ version: 1, heightCm: null, sex: null });
  });

  it('accepts only one concurrent profile update at the same version', async () => {
    const isolated = await signInAs(await createTestAccount('profile-race'));
    const save = (heightCm: string) =>
      request('/api/v1/profile', {
        method: 'PATCH',
        cookie: isolated.cookie,
        origin: origin(),
        json: { schemaVersion: 1, baseVersion: 1, changes: { heightCm } },
      });
    const responses = await Promise.all([save('170'), save('180')]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = responses.find((response) => response.status === 200);
    const conflict = responses.find((response) => response.status === 409);
    if (!winner || !conflict) throw new Error('Expected one winner and one conflict.');
    expect((await conflict.json()).current).toEqual(await winner.json());
  });

  it('rejects untrusted origins, malformed documents and unsupported time zones', async () => {
    const update = {
      mode: 'user',
      schemaVersion: 1,
      baseVersion: 3,
      changes: { timeZone: 'No/Such_Zone' },
    };
    expect(
      (await request('/api/v1/settings', { method: 'PATCH', cookie: owner.cookie, json: update }))
        .status,
    ).toBe(403);
    const send = (json: unknown) =>
      request('/api/v1/settings', {
        method: 'PATCH',
        cookie: owner.cookie,
        origin: origin(),
        json,
      });
    expect((await send(update)).status).toBe(400);
    expect((await send({ ...update, changes: {} })).status).toBe(400);
    expect((await send({ ...update, ownerId: 'other' })).status).toBe(400);
    expect(
      (
        await request('/api/v1/profile', {
          method: 'PATCH',
          cookie: owner.cookie,
          origin: origin(),
          headers: { 'content-type': 'text/plain' },
          body: '{}',
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await request('/api/v1/profile', {
          method: 'PATCH',
          cookie: owner.cookie,
          origin: origin(),
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ padding: 'x'.repeat(2048) }),
        })
      ).status,
    ).toBe(413);
  });
});
