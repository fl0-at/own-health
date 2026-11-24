import { describe, expect, it } from 'vitest';

import {
  DashboardQuerySchema,
  CreateBloodPressureEntryRequestSchema,
  EntryListQuerySchema,
  UpdateBloodPressureEntryRequestSchema,
} from './diary';

const validEntry = {
  id: 'a7de6e61-6a21-4c54-9823-08db9f046e3d',
  measuredAtLocal: '2026-04-15T12:34:56',
  timeZone: 'Europe/Vienna',
  systolicMmhg: 128,
  diastolicMmhg: 82,
};

describe('blood-pressure entry contracts', () => {
  it('accepts required and optional values without converting entered values', () => {
    expect(
      CreateBloodPressureEntryRequestSchema.parse({
        ...validEntry,
        pulseBpm: 64,
        note: 'After a walk',
        arm: 'left',
        posture: 'sitting',
      }),
    ).toMatchObject({
      ...validEntry,
      systolicMmhg: 128,
      diastolicMmhg: 82,
    });
  });

  it.each([
    { systolicMmhg: 0 },
    { systolicMmhg: 1000 },
    { systolicMmhg: 120.5 },
    { diastolicMmhg: -1 },
    { pulseBpm: Number.POSITIVE_INFINITY },
    { note: 'x'.repeat(4001) },
    { additional: true },
  ])('rejects invalid or unknown entry values %j', (invalid) => {
    expect(
      CreateBloodPressureEntryRequestSchema.safeParse({ ...validEntry, ...invalid }).success,
    ).toBe(false);
  });

  it('distinguishes value updates from explicit, complete time corrections', () => {
    const update = {
      systolicMmhg: validEntry.systolicMmhg,
      diastolicMmhg: validEntry.diastolicMmhg,
      version: 1,
    };
    expect(UpdateBloodPressureEntryRequestSchema.safeParse(update).success).toBe(true);
    expect(
      UpdateBloodPressureEntryRequestSchema.safeParse({
        ...update,
        measurementTime: { measuredAtLocal: validEntry.measuredAtLocal, timeZone: 'UTC' },
      }).success,
    ).toBe(true);
    expect(
      UpdateBloodPressureEntryRequestSchema.safeParse({
        ...update,
        measurementTime: { measuredAtLocal: validEntry.measuredAtLocal },
      }).success,
    ).toBe(false);
    expect(
      UpdateBloodPressureEntryRequestSchema.safeParse({
        ...update,
        measuredAtLocal: validEntry.measuredAtLocal,
        timeZone: validEntry.timeZone,
      }).success,
    ).toBe(false);
    expect(UpdateBloodPressureEntryRequestSchema.safeParse({ ...update, version: 0 }).success).toBe(
      false,
    );
  });
});

describe('entry list query contract', () => {
  it('defaults the bounded page size and requires date bounds as a pair', () => {
    expect(EntryListQuerySchema.parse({ timeZone: 'UTC' }).limit).toBe(50);
    expect(
      EntryListQuerySchema.safeParse({ timeZone: 'UTC', fromDate: '2026-01-01' }).success,
    ).toBe(false);
    expect(EntryListQuerySchema.safeParse({ timeZone: 'UTC', limit: '51' }).success).toBe(false);
  });

  describe('blood-pressure dashboard query contract', () => {
    it('requires an inclusive date range and a timezone', () => {
      expect(
        DashboardQuerySchema.safeParse({
          fromDate: '2026-04-01',
          throughDate: '2026-04-30',
          timeZone: 'Europe/Vienna',
        }).success,
      ).toBe(true);
      expect(
        DashboardQuerySchema.safeParse({
          fromDate: '2026-04-01',
          timeZone: 'Europe/Vienna',
        }).success,
      ).toBe(false);
    });
  });
});
