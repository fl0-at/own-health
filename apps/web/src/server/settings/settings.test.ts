import type { PrismaClient } from '@ownhealth/database';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { inferSettingsOnLogin } from './settings';

const OWNER_ID = '00000000-0000-4000-8000-00000000c0de';

function fakeDb(updateMany: () => Promise<unknown>) {
  const spy = vi.fn(updateMany);
  return { db: { userSettings: { updateMany: spy } } as unknown as PrismaClient, spy };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('inferSettingsOnLogin', () => {
  it('writes nothing without an explicit region tag', async () => {
    const { db, spy } = fakeDb(() => Promise.resolve({ count: 1 }));
    for (const header of [null, '', '*', 'en, de;q=0.9', 'not a tag']) {
      await inferSettingsOnLogin(db, OWNER_ID, header);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('swallows a failed write and logs only a value-free event', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const { db, spy } = fakeDb(() =>
      Promise.reject(new Error(`Synthetic inference fault for ${OWNER_ID} en-US-x-ohlogmk lb`)),
    );

    await expect(inferSettingsOnLogin(db, OWNER_ID, 'en-US-x-ohlogmk')).resolves.toBeUndefined();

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
