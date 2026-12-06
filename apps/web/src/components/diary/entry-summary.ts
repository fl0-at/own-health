import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';
import type { WeightUnit } from '@ownhealth/domain';
import { displaysPounds, displayWeight } from '../settings/weight-display';

import { bloodPressureAdapter } from './blood-pressure-adapter';
import { scalarValuesText } from './scalar-adapter';

export function entrySummary(
  entry: GenericEntry,
  tracker?: GenericTracker,
  weightUnit: WeightUnit = 'kg',
): string {
  if (tracker && entry.data.kind === 'numeric' && displaysPounds(tracker, weightUnit))
    return `${displayWeight(entry.data.values.value, tracker, weightUnit)} lb`;
  return entry.data.kind === 'blood_pressure'
    ? bloodPressureAdapter.valuesText(entry)
    : scalarValuesText(entry, tracker?.unit);
}
