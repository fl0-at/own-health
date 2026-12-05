import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';
import { describe, expect, it } from 'vitest';

import { countAdapter, durationAdapter, numericAdapter } from './scalar-adapter';

const id = '10000000-0000-4000-8000-000000000001';
const stamp = '2026-04-15T12:00:00.000Z';
const tracker: GenericTracker = {
  id,
  kind: 'numeric',
  builtinKey: null,
  name: 'Synthetic numeric',
  unit: 'units',
  displayPrecision: 2,
  inputMin: '0',
  inputMax: '10',
  configSchemaVersion: 1,
  archivedAt: null,
  version: 1,
};
const form = {
  ...numericAdapter.emptyForm(),
  measuredAtLocal: '2026-04-15T12:00:00',
  value: '0012.3400',
  note: 'Synthetic note',
};

describe('scalar form adapters', () => {
  it('keeps decimals exact, normalizes notation, and flags only values outside optional bounds', () => {
    const mutation = numericAdapter.createMutation(form, id, id, 'UTC');
    expect(mutation).toMatchObject({
      payload: { data: { values: { value: '12.34' } }, note: 'Synthetic note' },
    });
    expect(numericAdapter.boundarySignature(form, tracker)).toBe('12.34');
    expect(numericAdapter.boundarySignature({ ...form, value: '10' }, tracker)).toBeNull();
    expect(
      numericAdapter.boundarySignature(form, { ...tracker, inputMin: null, inputMax: null }),
    ).toBeNull();
    for (const value of ['NaN', 'Infinity', '1e2', '', ' 2', '1.1234567']) {
      expect(numericAdapter.createMutation({ ...form, value }, id, id, 'UTC')).toBeNull();
    }
  });

  it('accepts zero count and rejects fractional, negative and oversized counts', () => {
    expect(countAdapter.createMutation({ ...form, value: '0' }, id, id, 'UTC')).toMatchObject({
      payload: { data: { kind: 'count', values: { count: 0 } } },
    });
    for (const value of ['-1', '1.5', '2147483648', '1e2', '']) {
      expect(countAdapter.createMutation({ ...form, value }, id, id, 'UTC')).toBeNull();
    }
  });

  it('maps hours and minutes to integer seconds and preserves leftover seconds on value-only edits', () => {
    const draft = { ...form, hours: '2', minutes: '15', seconds: '0' };
    expect(durationAdapter.createMutation(draft, id, id, 'UTC')).toMatchObject({
      payload: { data: { values: { seconds: 8100 } } },
    });
    const entry: GenericEntry = {
      id,
      trackerId: id,
      data: { kind: 'duration', schemaVersion: 1, values: { seconds: 8107 } },
      occurredAt: stamp,
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 120,
      note: null,
      measurementSessionId: id,
      version: 2,
      createdAt: stamp,
      updatedAt: stamp,
    };
    const restored = durationAdapter.formForEntry(entry, 'UTC');
    expect(restored).toMatchObject({ hours: '2', minutes: '15', seconds: '7' });
    const update = durationAdapter.updateMutation(restored, entry, false, 'UTC', id, id);
    expect(update).toMatchObject({
      baseVersion: 2,
      payload: { data: { values: { seconds: 8107 } }, measurementSessionId: id },
    });
    expect(update?.payload).not.toHaveProperty('measurementTime', expect.anything());
    for (const invalid of [
      { minutes: '60' },
      { hours: '-1' },
      { hours: '600000' },
      { seconds: '60' },
    ]) {
      expect(durationAdapter.createMutation({ ...draft, ...invalid }, id, id, 'UTC')).toBeNull();
    }
  });
});
