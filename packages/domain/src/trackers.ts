/**
 * Tracker vocabulary shared by the server, the web UI and (later) the mobile
 * app. The PostgreSQL enums and CHECK constraints in packages/database mirror
 * these values; an integration test fails if they drift apart.
 */

/** The value shape of a tracker. It never changes after the tracker is created. */
export const TRACKER_KINDS = ['blood_pressure', 'numeric', 'count', 'duration'] as const;
export type TrackerKind = (typeof TRACKER_KINDS)[number];

export const TRACKER_KIND_RULES = {
  blood_pressure: {
    kpis: ['latest', 'mean', 'count', 'days'] as const,
    aggregation: 'measurement_mean',
  },
  numeric: {
    kpis: ['latest', 'count', 'mean', 'minimum', 'maximum'] as const,
    aggregation: 'measurement_mean',
  },
  count: { kpis: ['total', 'count'] as const, aggregation: 'daily_total' },
  duration: { kpis: ['total', 'count'] as const, aggregation: 'daily_total' },
} as const satisfies Record<
  TrackerKind,
  {
    readonly kpis: readonly string[];
    readonly aggregation: 'measurement_mean' | 'daily_total';
  }
>;

export const BUILTIN_TRACKER_KEYS = [
  'blood_pressure',
  'cigarettes',
  'weight',
  'sleep_duration',
  'coffee',
] as const;
export type BuiltinTrackerKey = (typeof BUILTIN_TRACKER_KEYS)[number];

export interface BuiltinTrackerDefinition {
  readonly kind: TrackerKind;
  /** Canonical storage unit. Display units are a presentation concern. */
  readonly canonicalUnit: string | null;
}

export const BUILTIN_TRACKERS: Readonly<Record<BuiltinTrackerKey, BuiltinTrackerDefinition>> = {
  blood_pressure: { kind: 'blood_pressure', canonicalUnit: 'mmHg' },
  cigarettes: { kind: 'count', canonicalUnit: null },
  weight: { kind: 'numeric', canonicalUnit: 'kg' },
  sleep_duration: { kind: 'duration', canonicalUnit: 's' },
  coffee: { kind: 'count', canonicalUnit: null },
};

export const BLOOD_PRESSURE_ARMS = ['left', 'right'] as const;
export type BloodPressureArm = (typeof BLOOD_PRESSURE_ARMS)[number];

export const BLOOD_PRESSURE_POSTURES = ['sitting', 'standing', 'lying'] as const;
export type BloodPressurePosture = (typeof BLOOD_PRESSURE_POSTURES)[number];

/**
 * Storage limits. These are data-integrity limits enforced by the database,
 * not clinical ranges: a reading inside them can still be unusual, and the UI
 * asks for confirmation rather than rejecting or changing it.
 */
export const STORAGE_LIMITS = {
  trackerNameMaxLength: 100,
  unitMaxLength: 32,
  displayPrecisionMax: 6,
  noteMaxLength: 4000,
  /** Exclusive bounds for systolic, diastolic (mmHg) and pulse (bpm). */
  vitalSignExclusiveMin: 0,
  vitalSignExclusiveMax: 1000,
} as const;
