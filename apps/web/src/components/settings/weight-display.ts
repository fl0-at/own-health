import type { GenericTracker } from '@ownhealth/contracts';
import { kilogramsToPounds, type WeightUnit } from '@ownhealth/domain';

export function displaysPounds(tracker: GenericTracker, unit: WeightUnit): boolean {
  return tracker.kind === 'numeric' && tracker.builtinKey === 'weight' && unit === 'lb';
}

export function displayWeight(value: string, tracker: GenericTracker, unit: WeightUnit): string {
  return displaysPounds(tracker, unit) ? kilogramsToPounds(value) : value;
}

export function displayUnit(tracker: GenericTracker, unit: WeightUnit): string | undefined {
  return displaysPounds(tracker, unit)
    ? 'lb'
    : tracker.kind === 'duration'
      ? undefined
      : (tracker.unit ?? undefined);
}
