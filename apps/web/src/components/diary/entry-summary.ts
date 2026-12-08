import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';
import type { WeightUnit } from '@ownhealth/domain';

import type { Formatters, Translator } from '../i18n/create-formatters';
import { unitLabel } from '../i18n/unit-label';
import { displaysPounds, displayWeight } from '../settings/weight-display';

/** The values of an entry in the UI language ("72,5 kg", "128/82 mmHg, Puls 64 S/min"). */
export function entrySummary(
  entry: GenericEntry,
  t: Translator,
  fmt: Formatters,
  tracker?: GenericTracker,
  weightUnit: WeightUnit = 'kg',
): string {
  const unit = (symbol: string | null | undefined) => ({
    hasUnit: symbol ? 'yes' : 'no',
    unit: symbol ? unitLabel(symbol, t) : '',
  });
  switch (entry.data.kind) {
    case 'blood_pressure': {
      const { systolicMmhg, diastolicMmhg, pulseBpm } = entry.data.values;
      return t('entry.summary.bloodPressure', {
        systolic: String(systolicMmhg),
        diastolic: String(diastolicMmhg),
        hasPulse: pulseBpm === null ? 'no' : 'yes',
        pulse: pulseBpm === null ? '' : String(pulseBpm),
      });
    }
    case 'numeric': {
      const pounds = tracker !== undefined && displaysPounds(tracker, weightUnit);
      const value = tracker
        ? displayWeight(entry.data.values.value, tracker, weightUnit)
        : entry.data.values.value;
      return t('entry.summary.value', {
        value: fmt.decimal(value),
        ...unit(pounds ? 'lb' : tracker?.unit),
      });
    }
    case 'count':
      return t('entry.summary.count', {
        count: fmt.count(entry.data.values.count),
        ...unit(tracker?.unit),
      });
    case 'duration':
      return fmt.duration(entry.data.values.seconds);
  }
}
