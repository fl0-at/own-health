import type { PrismaClient } from '@ownhealth/database';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { inferSettingsOnLogin } from './settings';

const OWNER_ID = '00000000-0000-4000-8000-00000000c0de';

function fakeDb(executeRaw: () => Promise<unknown>) {
  const spy = vi.fn(executeRaw);
  const read = vi.fn(() => Promise.resolve({ locale: 'de', localeSource: 'inferred' }));
  return {
    db: {
      $executeRaw: spy,
      userSettings: { findUniqueOrThrow: read },
    } as unknown as PrismaClient,
    spy,
    read,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('inferSettingsOnLogin', () => {
  it('negotiates against the catalogues in one statement and returns the stored language', async () => {
    const { db, spy, read } = fakeDb(() => Promise.resolve(1));
    await expect(inferSettingsOnLogin(db, OWNER_ID, 'de-AT, en;q=0.5')).resolves.toEqual({
      locale: 'de',
      localeSource: 'inferred',
    });
    expect(spy).toHaveBeenCalledOnce();
    // Tagged template: the negotiated catalogue tag is a bound value, never SQL text.
    expect(spy.mock.calls[0]?.slice(1)).toContain('de');
    expect(spy.mock.calls[0]?.slice(1)).not.toContain('de-AT');
    expect(read).toHaveBeenCalledOnce();
  });
  it('swallows a failed write and logs only a value-free event', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const { db, spy } = fakeDb(() =>
      Promise.reject(new Error(`Synthetic inference fault for ${OWNER_ID} en-US-x-ohlogmk lb`)),
    );

    await expect(inferSettingsOnLogin(db, OWNER_ID, 'en-US-x-ohlogmk')).resolves.toBeNull();

    expect(spy).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
    const line = String(write.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({
      level: 'warn',
      event: 'settings.inference.failed',
      errorName: 'Error',
    });
    for (const value of ['Synthetic', OWNER_ID, 'ohlogmk', 'en-US', 'lb', 'ft_in']) {
      expect(line).not.toContain(value);
    }
  });
});
