import { isCanonicalDecimal } from './decimal';
import type { TrackerKind } from './trackers';

export type TrackerValues =
  | {
      readonly kind: 'blood_pressure';
      readonly schemaVersion: 1;
      readonly values: {
        readonly systolicMmhg: number;
        readonly diastolicMmhg: number;
        readonly pulseBpm: number | null;
        readonly arm: 'left' | 'right' | null;
        readonly posture: 'sitting' | 'standing' | 'lying' | null;
      };
    }
  | {
      readonly kind: 'numeric';
      readonly schemaVersion: 1;
      readonly values: { readonly value: string };
    }
  | {
      readonly kind: 'count';
      readonly schemaVersion: 1;
      readonly values: { readonly count: number };
    }
  | {
      readonly kind: 'duration';
      readonly schemaVersion: 1;
      readonly values: { readonly seconds: number };
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return (
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
  );
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** Validate the normalized, versioned value shape without changing a measurement. */
export function isTrackerValues(input: unknown): input is TrackerValues {
  if (
    !isRecord(input) ||
    !hasKeys(input, ['kind', 'schemaVersion', 'values']) ||
    input['schemaVersion'] !== 1 ||
    !isRecord(input['values'])
  ) {
    return false;
  }
  const values = input['values'];
  switch (input['kind']) {
    case 'blood_pressure':
      return (
        hasKeys(values, ['systolicMmhg', 'diastolicMmhg', 'pulseBpm', 'arm', 'posture']) &&
        isInteger(values['systolicMmhg'], 1, 999) &&
        isInteger(values['diastolicMmhg'], 1, 999) &&
        (values['pulseBpm'] === null || isInteger(values['pulseBpm'], 1, 999)) &&
        (values['arm'] === null || values['arm'] === 'left' || values['arm'] === 'right') &&
        (values['posture'] === null ||
          values['posture'] === 'sitting' ||
          values['posture'] === 'standing' ||
          values['posture'] === 'lying')
      );
    case 'numeric':
      return (
        hasKeys(values, ['value']) &&
        typeof values['value'] === 'string' &&
        isCanonicalDecimal(values['value'])
      );
    case 'count':
      return hasKeys(values, ['count']) && isInteger(values['count'], 0, 2_147_483_647);
    case 'duration':
      return hasKeys(values, ['seconds']) && isInteger(values['seconds'], 0, 2_147_483_647);
    default:
      return false;
  }
}

export function assertTrackerValues(
  kind: TrackerKind,
  input: unknown,
): asserts input is TrackerValues {
  if (!isTrackerValues(input) || input.kind !== kind) {
    throw new TypeError('Invalid or mismatched tracker values.');
  }
}
