import { NO_STORE_CACHE_CONTROL, ProfileSchema, SettingsSchema } from '@ownhealth/contracts';
import pg from 'pg';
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
  type SignedIn,
} from '../support/app';
import { SESSION_COOKIE_NAME } from '../support/constants';

let owner: SignedIn;
let other: SignedIn;
let ownerId: string;
let migrator: pg.Client;

const migratorUrl = process.env['MIGRATION_DATABASE_URL'];
if (!migratorUrl) {
  throw new Error('MIGRATION_DATABASE_URL is required for the inference fault test.');
}

beforeAll(async () => {
  migrator = new pg.Client({ connectionString: migratorUrl });
  await migrator.connect();
  const account = await createTestAccount('settings-owner');
  ownerId = account.id;
  owner = await signInAs(account);
  other = await signInAs(await createTestAccount('settings-other'));
});

afterAll(async () => {
  await migrator.end();
  await closeTestDb();
});

const credentials = ({ email, password }: { email: string; password: string }) => ({
  email,
  password,
});

const settingsRow = (id: string) =>
  testDb().userSettings.findUniqueOrThrow({ where: { ownerId: id } });

describe('settings and profile', () => {
  it('infers once on concurrent logins and preserves a later user choice', async () => {
    const account = await createTestAccount('settings-login');
    const signIn = (language: string) =>
      login(credentials(account), { headers: { 'accept-language': language } });
    const responses = await Promise.all([signIn('en-US,en;q=0.9'), signIn('en-US,en;q=0.9')]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 2,
      unitsSource: 'inferred',
      weightUnit: 'lb',
      heightUnit: 'ft_in',
    });
    await testDb().userSettings.update({
      where: { ownerId: account.id },
      data: { unitsSource: 'user', weightUnit: 'kg', heightUnit: 'cm', version: 3 },
    });
    expect((await signIn('en-US')).status).toBe(200);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 3,
      unitsSource: 'user',
      weightUnit: 'kg',
      heightUnit: 'cm',
    });
  });

  it('infers metric from an explicit non-imperial region', async () => {
    const account = await createTestAccount('settings-region');
    expect(
      (await login(credentials(account), { headers: { 'accept-language': 'de, de-AT;q=0.8' } }))
        .status,
    ).toBe(200);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 2,
      unitsSource: 'inferred',
      weightUnit: 'kg',
      heightUnit: 'cm',
      locale: 'de',
      localeSource: 'inferred',
    });
  });

  it('infers no units without an explicit region tag but records the first language', async () => {
    const account = await createTestAccount('settings-no-region');
    for (const language of ['en, de;q=0.9', '*', 'not a tag']) {
      const response = await login(credentials(account), {
        headers: { 'accept-language': language },
      });
      expect(response.status, language).toBe(200);
    }
    expect(await settingsRow(account.id)).toMatchObject({
      version: 2,
      unitsSource: 'default',
      weightUnit: 'kg',
      heightUnit: 'cm',
      locale: 'en',
      localeSource: 'inferred',
    });
  });

  it('writes nothing at sign-in when no catalogue matches and no region is given', async () => {
    const account = await createTestAccount('settings-no-match');
    for (const language of ['*', 'not a tag', 'fr']) {
      const response = await login(credentials(account), {
        headers: { 'accept-language': language },
      });
      expect(response.status, language).toBe(200);
    }
    expect(await settingsRow(account.id)).toMatchObject({
      version: 1,
      unitsSource: 'default',
      locale: 'en',
      localeSource: 'default',
    });
  });

  it('keeps a first inferred English when a later sign-in negotiates German', async () => {
    const account = await createTestAccount('settings-en-then-de');
    const signIn = (language: string) =>
      login(credentials(account), { headers: { 'accept-language': language } });
    expect((await signIn('en')).status).toBe(200);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 2,
      locale: 'en',
      localeSource: 'inferred',
    });
    expect((await signIn('de')).status).toBe(200);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 2,
      locale: 'en',
      localeSource: 'inferred',
    });
  });

  it('infers the language once, keeps a chosen one and sends it to signed-out pages', async () => {
    const account = await createTestAccount('settings-language');
    const signIn = (language: string) =>
      login(credentials(account), { headers: { 'accept-language': language } });
    const localeCookies = (response: Response) =>
      parseSetCookies(response).filter((cookie) => cookie.name === 'ownhealth-locale');

    const inferred = await signIn('de');
    expect(localeCookies(inferred)).toEqual([]);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 2,
      unitsSource: 'default',
      locale: 'de',
      localeSource: 'inferred',
    });
    // Inferred once: a later browser language does not override it.
    await signIn('en');
    expect(await settingsRow(account.id)).toMatchObject({ version: 2, locale: 'de' });

    const session = await signInAs(account);
    const send = (json: unknown) =>
      request('/api/v1/settings', {
        method: 'PATCH',
        cookie: session.cookie,
        origin: origin(),
        json: { mode: 'user', schemaVersion: 2, baseVersion: 2, ...(json as object) },
      });
    const unsupported = await send({ changes: { locale: 'fr' } });
    expect(unsupported.status).toBe(400);
    expect(await unsupported.json()).toMatchObject({ code: 'unsupported_locale' });
    for (const invalid of [
      { changes: { locale: 'DE' } },
      { changes: { locale: 'de', localeSource: 'default' } },
      { changes: { localeSource: 'user' } },
      { schemaVersion: 1, changes: { locale: 'de' } },
    ]) {
      const response = await send(invalid);
      expect(response.status, JSON.stringify(invalid)).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'invalid_request' });
    }

    const chosen = await send({ changes: { locale: 'en' } });
    expect(chosen.status).toBe(200);
    expect(SettingsSchema.parse(await chosen.json())).toMatchObject({
      schemaVersion: 2,
      version: 3,
      locale: 'en',
      localeSource: 'user',
    });
    const withChoice = await signIn('de');
    expect(localeCookies(withChoice).map((cookie) => cookie.value)).toEqual(['en']);
    expect(await settingsRow(account.id)).toMatchObject({ version: 3, localeSource: 'user' });

    const forgotten = await send({ baseVersion: 3, changes: { localeSource: 'default' } });
    expect(forgotten.status).toBe(200);
    expect(SettingsSchema.parse(await forgotten.json())).toMatchObject({
      version: 4,
      locale: 'en',
      localeSource: 'default',
    });
    expect(localeCookies(await signIn('de-CH'))).toEqual([]);
    expect(await settingsRow(account.id)).toMatchObject({
      version: 5,
      locale: 'de',
      localeSource: 'inferred',
    });
  });

  it('signs in unchanged when the inference write fails', async () => {
    const account = await createTestAccount('settings-fault');
    const headers = { 'accept-language': 'en-US-x-ohlogmk' };
    await migrator.query(`
      CREATE FUNCTION public.ownhealth_test_fail_inference() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.owner_id = '${account.id}'::uuid THEN
          RAISE EXCEPTION 'Synthetic inference fault.' USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
      END
      $$;
    `);
    await migrator.query(`
      CREATE TRIGGER ownhealth_test_fail_inference BEFORE UPDATE ON user_settings
      FOR EACH ROW EXECUTE FUNCTION public.ownhealth_test_fail_inference();
    `);
    let failed: Response;
    try {
      failed = await login(credentials(account), { headers });
    } finally {
      await migrator.query('DROP TRIGGER IF EXISTS ownhealth_test_fail_inference ON user_settings');
      await migrator.query('DROP FUNCTION IF EXISTS public.ownhealth_test_fail_inference()');
    }
    expect(await settingsRow(account.id)).toMatchObject({ version: 1, unitsSource: 'default' });

    const succeeded = await login(credentials(account), { headers });
    expect(await settingsRow(account.id)).toMatchObject({ version: 2, unitsSource: 'inferred' });
    expect(failed.status).toBe(200);
    expect(failed.status).toBe(succeeded.status);
    expect(await failed.json()).toEqual(await succeeded.json());
    const cookieNames = (response: Response) =>
      parseSetCookies(response)
        .map((cookie) => cookie.name)
        .sort();
    expect(cookieNames(failed)).toEqual(cookieNames(succeeded));
    const token = parseSetCookies(failed).find((cookie) => cookie.name === SESSION_COOKIE_NAME);
    if (!token) throw new Error('The sign-in after a failed inference set no session cookie.');
    expect(
      (await request('/api/v1/auth/session', { cookie: `${token.name}=${token.value}` })).status,
    ).toBe(200);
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
          schemaVersion: 2,
          version: 1,
          timeZone: 'Europe/Vienna',
          weightUnit: 'kg',
          heightUnit: 'cm',
          unitsSource: 'default',
          locale: 'en',
          localeSource: 'default',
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
    ).toMatchObject({ version: 1, unitsSource: 'default' });
  });

  it('validates, saves, conflicts and clears private profile data', async () => {
    const send = (json: unknown) =>
      request('/api/v1/profile', { method: 'PATCH', cookie: owner.cookie, origin: origin(), json });
    const changes = { heightCm: '171.45', sex: 'prefer_not_to_say' };
    const saved = await send({ schemaVersion: 1, baseVersion: 1, changes });
    expect(saved.status).toBe(200);
    expect(saved.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    expect(ProfileSchema.parse(await saved.json())).toMatchObject({ version: 2, ...changes });
    const conflict = await send({ schemaVersion: 1, baseVersion: 1, changes });
    expect(conflict.status).toBe(409);
    expect(conflict.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);
    const unusual = await send({ schemaVersion: 1, baseVersion: 2, changes: { heightCm: '300' } });
    expect(unusual.status).toBe(400);
    expect(await unusual.json()).toMatchObject({ code: 'unusual_value_confirmation_required' });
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
    for (const path of ['/api/v1/settings', '/api/v1/profile']) {
      const anonymous = await request(path, { method: 'PATCH', origin: origin(), json: update });
      expect(anonymous.status, path).toBe(401);
      expect(anonymous.headers.get('cache-control'), path).toBe(NO_STORE_CACHE_CONTROL);
    }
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
    const invalidZone = await send(update);
    expect(invalidZone.status).toBe(400);
    expect(await invalidZone.json()).toMatchObject({ code: 'invalid_time_zone' });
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

  it('saves a time zone known to both Node and PostgreSQL without choosing units', async () => {
    const isolated = await signInAs(await createTestAccount('settings-zone'));
    const send = (baseVersion: number, timeZone: string) =>
      request('/api/v1/settings', {
        method: 'PATCH',
        cookie: isolated.cookie,
        origin: origin(),
        json: { mode: 'user', schemaVersion: 1, baseVersion, changes: { timeZone } },
      });
    // Node resolves zone names case-insensitively; PostgreSQL's list does not.
    const miscased = await send(1, 'america/new_york');
    expect(miscased.status).toBe(400);
    expect(await miscased.json()).toMatchObject({ code: 'invalid_time_zone' });
    const saved = await send(1, 'America/New_York');
    expect(saved.status).toBe(200);
    expect(SettingsSchema.parse(await saved.json())).toMatchObject({
      version: 2,
      timeZone: 'America/New_York',
      unitsSource: 'default',
    });
    expect(
      (
        await request('/api/v1/settings', {
          method: 'PATCH',
          cookie: isolated.cookie,
          origin: origin(),
          json: {
            mode: 'infer',
            schemaVersion: 1,
            baseVersion: 2,
            changes: { weightUnit: 'lb', heightUnit: 'ft_in' },
          },
        })
      ).status,
    ).toBe(200);
  });
});
