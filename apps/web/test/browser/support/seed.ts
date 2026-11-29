import { randomUUID } from 'node:crypto';

import { testDb, type BrowserAccount } from './accounts';

const DAY = 86_400_000;

/** UTC calendar date `daysAgo` days before today, at the given UTC hour. */
export function utcDaysAgo(daysAgo: number, hour: number): Date {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return new Date(today.getTime() - daysAgo * DAY + hour * 3_600_000);
}

export interface SeedReading {
  readonly occurredAt: Date;
  readonly systolic: number;
  readonly diastolic: number;
  readonly pulse: number | null;
  readonly note?: string;
}

/** Inserts synthetic readings directly; the account's tracker must already exist. */
export async function seed(
  account: BrowserAccount,
  readings: readonly SeedReading[],
): Promise<void> {
  const tracker = await testDb().tracker.findUniqueOrThrow({
    where: { ownerId_builtinKey: { ownerId: account.id, builtinKey: 'blood_pressure' } },
  });
  await testDb().entry.createMany({
    data: readings.map((reading) => ({
      id: randomUUID(),
      ownerId: account.id,
      trackerId: tracker.id,
      kind: 'blood_pressure' as const,
      occurredAt: reading.occurredAt,
      originalTimezone: 'UTC',
      originalUtcOffsetMinutes: 0,
      systolicMmhg: reading.systolic,
      diastolicMmhg: reading.diastolic,
      pulseBpm: reading.pulse,
      note: reading.note ?? null,
    })),
  });
}
