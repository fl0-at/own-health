import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';
import { describe, expect, it } from 'vitest';

import { catalogueTranslator } from '../../../test/support/english';
import { scalarUnit, type ScalarDetail } from '../dashboard/scalar-data';
import { entrySummary } from '../diary/entry-summary';
import { createFormatters } from './create-formatters';
import { unitLabel } from './unit-label';

const germanT = catalogueTranslator('de');
const germanFormatters = createFormatters('de', (key, values) => germanT(key, values));

// Synthetic trackers: only the fields the unit label reads matter.
const tracker = (patch: Partial<GenericTracker>) =>
  ({
    id: '10000000-0000-4000-8000-000000000001',
    kind: 'count',
    builtinKey: null,
    name: 'Synthetic pulse',
    unit: 'bpm',
    displayPrecision: null,
    inputMin: null,
    inputMax: null,
    archivedAt: null,
    ...patch,
  }) as GenericTracker;

function entry(data: GenericEntry['data']): GenericEntry {
  return { data } as GenericEntry;
}

describe('unit labels in German', () => {
  const custom = tracker({});

  it('shows a custom tracker unit exactly as typed, even when it matches a known unit', () => {
    expect(unitLabel('bpm', custom, germanT)).toBe('bpm');
    expect(unitLabel('mmHg', custom, germanT)).toBe('mmHg');
    expect(
      entrySummary(
        entry({ kind: 'count', schemaVersion: 1, values: { count: 64 } }),
        germanT,
        germanFormatters,
        custom,
      ),
    ).toBe('64 bpm');
    expect(scalarUnit({ tracker: custom } as ScalarDetail, germanT)).toEqual({
      kind: 'unit',
      text: 'bpm',
    });
  });

  it('translates application units and the built-in blood-pressure pulse', () => {
    expect(unitLabel('bpm', 'application', germanT)).toBe('S/min');
    expect(unitLabel('bpm', { builtinKey: 'blood_pressure' }, germanT)).toBe('S/min');
    expect(
      entrySummary(
        entry({
          kind: 'blood_pressure',
          schemaVersion: 1,
          values: {
            systolicMmhg: 128,
            diastolicMmhg: 82,
            pulseBpm: 64,
            arm: null,
            posture: null,
          },
        }),
        germanT,
        germanFormatters,
        tracker({ kind: 'blood_pressure', builtinKey: 'blood_pressure', unit: 'mmHg' }),
      ),
    ).toBe('128/82 mmHg, Puls 64 S/min');
  });
});
