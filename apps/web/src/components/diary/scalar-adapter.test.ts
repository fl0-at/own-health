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
    const mutation = numericAdapter.createMutation(form, id, id, 'UTC', 'en');
    expect(mutation).toMatchObject({
      payload: { data: { values: { value: '12.34' } }, note: 'Synthetic note' },
    });
    expect(numericAdapter.boundarySignature(form, 'en', tracker)).toBe('12.34');
    expect(numericAdapter.boundarySignature({ ...form, value: '10' }, 'en', tracker)).toBeNull();
    expect(
      numericAdapter.boundarySignature(form, 'en', { ...tracker, inputMin: null, inputMax: null }),
    ).toBeNull();
    for (const value of ['NaN', 'Infinity', '1e2', '', ' ', '1 2', '1.1234567']) {
      expect(numericAdapter.createMutation({ ...form, value }, id, id, 'UTC', 'en')).toBeNull();
    }
  });

  it('ignores surrounding spaces but rejects spaces inside a number', () => {
    expect(
      numericAdapter.createMutation({ ...form, value: ' 72,5\t' }, id, id, 'UTC', 'de'),
    ).toMatchObject({ payload: { data: { values: { value: '72.5' } } } });
    expect(
      numericAdapter.createMutation({ ...form, value: '72 ,5' }, id, id, 'UTC', 'de'),
    ).toBeNull();
    expect(numericAdapter.invalidValues?.({ ...form, value: '72 ,5' }, 'de')).toBe(
      'common.decimalFormat',
    );
    expect(
      countAdapter.createMutation({ ...form, value: ' 3 ' }, id, id, 'UTC', 'en'),
    ).toMatchObject({ payload: { data: { values: { count: 3 } } } });
    expect(countAdapter.createMutation({ ...form, value: '1 0' }, id, id, 'UTC', 'en')).toBeNull();
    const duration = { ...form, hours: ' 1', minutes: '5 ', seconds: '0' };
    expect(durationAdapter.createMutation(duration, id, id, 'UTC', 'en')).toMatchObject({
      payload: { data: { values: { seconds: 3900 } } },
    });
    expect(
      durationAdapter.createMutation({ ...duration, minutes: '1 5' }, id, id, 'UTC', 'en'),
    ).toBeNull();
  });

  it('accepts zero count and rejects fractional, negative and oversized counts', () => {
    expect(countAdapter.createMutation({ ...form, value: '0' }, id, id, 'UTC', 'en')).toMatchObject(
      {
        payload: { data: { kind: 'count', values: { count: 0 } } },
      },
    );
    for (const value of ['-1', '1.5', '2147483648', '1e2', '']) {
      expect(countAdapter.createMutation({ ...form, value }, id, id, 'UTC', 'en')).toBeNull();
    }
  });

  it('maps hours and minutes to integer seconds and preserves leftover seconds on value-only edits', () => {
    const draft = { ...form, hours: '2', minutes: '15', seconds: '0' };
    expect(durationAdapter.createMutation(draft, id, id, 'UTC', 'en')).toMatchObject({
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
    const restored = durationAdapter.formForEntry(entry, 'UTC', 'en');
    expect(restored).toMatchObject({ hours: '2', minutes: '15', seconds: '7' });
    const update = durationAdapter.updateMutation(restored, entry, false, 'UTC', id, id, 'en');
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
      expect(
        durationAdapter.createMutation({ ...draft, ...invalid }, id, id, 'UTC', 'en'),
      ).toBeNull();
    }
  });

  it('reads and prefills decimals in the language format, sending the canonical dot', () => {
    const german = { ...form, value: '72,5' };
    expect(numericAdapter.createMutation(german, id, id, 'UTC', 'de')).toMatchObject({
      payload: { data: { values: { value: '72.5' } } },
    });
    expect(
      numericAdapter.createMutation({ ...form, value: '72.5' }, id, id, 'UTC', 'de'),
    ).toBeNull();
    expect(numericAdapter.invalidValues?.({ ...form, value: '72.5' }, 'de')).toBe(
      'common.decimalFormat',
    );
    expect(numericAdapter.invalidValues?.({ ...form, value: '1.000,5' }, 'de')).toBe(
      'common.decimalFormat',
    );
    expect(numericAdapter.invalidValues?.({ ...form, value: '72,5' }, 'en')).toBe(
      'common.decimalFormat',
    );
    const entry: GenericEntry = {
      id,
      trackerId: id,
      data: { kind: 'numeric', schemaVersion: 1, values: { value: '72.5' } },
      occurredAt: stamp,
      originalTimezone: 'UTC',
      originalUtcOffsetMinutes: 0,
      note: null,
      measurementSessionId: id,
      version: 1,
      createdAt: stamp,
      updatedAt: stamp,
    };
    expect(numericAdapter.formForEntry(entry, 'UTC', 'de').value).toBe('72,5');
    expect(numericAdapter.formForEntry(entry, 'UTC', 'en').value).toBe('72.5');
  });
});
