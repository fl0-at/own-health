/**
 * Fixed, synthetic fixtures shared by every platform's tests. They contain no
 * real personal or health data.
 */

export interface DecimalFixture {
  readonly input: string;
  readonly canonical: string;
}

export const VALID_DECIMAL_FIXTURES: readonly DecimalFixture[] = [
  { input: '0', canonical: '0' },
  { input: '-0', canonical: '0' },
  { input: '0.0', canonical: '0' },
  { input: '007', canonical: '7' },
  { input: '82.50', canonical: '82.5' },
  { input: '82.450000', canonical: '82.45' },
  { input: '-1.5', canonical: '-1.5' },
  { input: '0.000001', canonical: '0.000001' },
  { input: '0.1', canonical: '0.1' },
  { input: '0.3', canonical: '0.3' },
  { input: '999999999999.999999', canonical: '999999999999.999999' },
];

export const INVALID_DECIMAL_FIXTURES: readonly string[] = [
  '',
  ' ',
  '1e3',
  '1,5',
  '+1',
  '.5',
  '5.',
  '1 000',
  'NaN',
  'Infinity',
  '0x10',
  '1000000000000',
  '0.0000001',
  '--1',
];

export const TRACKER_VALUE_FIXTURES = {
  blood_pressure: [
    {
      kind: 'blood_pressure',
      schemaVersion: 1,
      values: { systolicMmhg: 120, diastolicMmhg: 80, pulseBpm: 60, arm: null, posture: null },
    },
    {
      kind: 'blood_pressure',
      schemaVersion: 1,
      values: {
        systolicMmhg: 130,
        diastolicMmhg: 84,
        pulseBpm: null,
        arm: 'left',
        posture: 'sitting',
      },
    },
  ],
  numeric: [
    { kind: 'numeric', schemaVersion: 1, values: { value: '-0.000001' } },
    { kind: 'numeric', schemaVersion: 1, values: { value: '999999999999.999999' } },
  ],
  count: [
    { kind: 'count', schemaVersion: 1, values: { count: 0 } },
    { kind: 'count', schemaVersion: 1, values: { count: 2147483647 } },
  ],
  duration: [
    { kind: 'duration', schemaVersion: 1, values: { seconds: 2147483647 } },
    { kind: 'duration', schemaVersion: 1, values: { seconds: 2147483647 } },
  ],
} as const;
