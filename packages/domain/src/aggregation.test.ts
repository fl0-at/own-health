import { describe, expect, it } from 'vitest';

import { formatExactMean, toChartNumberProjection } from './aggregation';

describe('exact mean display formatting', () => {
  it.each([
    { mean: { sum: '246', sampleCount: 2 }, decimalPlaces: 1, expected: '123.0' },
    { mean: { sum: '1', sampleCount: 3 }, decimalPlaces: 1, expected: '0.3' },
    { mean: { sum: '2', sampleCount: 3 }, decimalPlaces: 1, expected: '0.7' },
    { mean: { sum: '-2', sampleCount: 3 }, decimalPlaces: 1, expected: '-0.7' },
    { mean: { sum: '10', sampleCount: 2 }, decimalPlaces: 1, expected: '5.0' },
    { mean: { sum: '10', sampleCount: 2 }, decimalPlaces: 0, expected: '5' },
  ])('rounds $mean only for display', ({ mean, decimalPlaces, expected }) => {
    expect(formatExactMean(mean, decimalPlaces)).toBe(expected);
  });

  it('returns unavailable for a missing sample and rejects malformed aggregates', () => {
    expect(formatExactMean(null)).toBeNull();
    expect(formatExactMean({ sum: '0', sampleCount: 0 })).toBeNull();
    expect(() => formatExactMean({ sum: '1.2', sampleCount: 2 })).toThrow(TypeError);
  });

  it('exposes an explicit numeric projection only for chart coordinates', () => {
    expect(toChartNumberProjection({ sum: '257', sampleCount: 2 })).toBe(128.5);
  });
});
