import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';

import { bloodPressureAdapter } from './blood-pressure-adapter';
import { scalarValuesText } from './scalar-adapter';

export function entrySummary(entry: GenericEntry, tracker?: GenericTracker): string {
  return entry.data.kind === 'blood_pressure'
    ? bloodPressureAdapter.valuesText(entry)
    : scalarValuesText(entry, tracker?.unit);
}
