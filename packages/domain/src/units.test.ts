import { describe, expect, it } from 'vitest';

import {
  centimetresToFeetInches,
  feetInchesToCentimetres,
  inferDefaultUnits,
  inferRegionalUnits,
  kilogramsToPounds,
  kilogramsMeanToPounds,
} from './units';

describe('region-based units', () => {
  it.each(['en-US', 'en-LR', 'my-MM'])('uses imperial units for %s', (language) => {
    expect(inferDefaultUnits([language])).toEqual({ weightUnit: 'lb', heightUnit: 'ft_in' });
  });
  it.each([[[]], [['en']], [['en-GB']], [['de-AT']], [['invalid_tag']]])(
    'uses metric without a matching explicit region: %s',
    (languages) => {
      expect(inferDefaultUnits(languages)).toEqual({ weightUnit: 'kg', heightUnit: 'cm' });
    },
  );
  it('uses the first explicit region, skipping unqualified languages', () => {
    expect(inferDefaultUnits(['en', 'en-US', 'de-AT']).weightUnit).toBe('lb');
    expect(inferDefaultUnits(['en-GB', 'en-US']).weightUnit).toBe('kg');
  });
  it('reports whether an explicit region was found', () => {
    expect(inferRegionalUnits(['en', 'de', 'invalid_tag'])).toBeNull();
    expect(inferRegionalUnits([])).toBeNull();
    expect(inferRegionalUnits(['de', 'de-AT'])).toEqual({ weightUnit: 'kg', heightUnit: 'cm' });
  });
});

describe('exact display unit conversions', () => {
  it('rounds rational weight means half to even without rounding kg first', () => {
    expect(kilogramsMeanToPounds({ sum: '0.453592', sampleCount: 2 })).toBe('0.5');
    expect(kilogramsMeanToPounds({ sum: '45.359237', sampleCount: 2000 })).toBe('0.0');
    expect(kilogramsMeanToPounds({ sum: '136.077711', sampleCount: 2000 })).toBe('0.2');
    expect(kilogramsMeanToPounds({ sum: '2000000000000', sampleCount: 2 })).toBe('2204622621848.8');
    expect(() => kilogramsMeanToPounds({ sum: '1', sampleCount: 0 })).toThrow();
  });
  it('converts kilograms to pounds with one decimal', () => {
    expect(kilogramsToPounds('81.873423')).toBe('180.5');
    expect(kilogramsToPounds('0')).toBe('0.0');
    expect(kilogramsToPounds('-1')).toBe('-2.2');
  });
  it('rounds inch ties half to even and carries into feet', () => {
    expect(centimetresToFeetInches('0.127')).toEqual({ feet: '0', inches: '0.0' });
    expect(centimetresToFeetInches('0.381')).toEqual({ feet: '0', inches: '0.2' });
    expect(centimetresToFeetInches('30.353')).toEqual({ feet: '1', inches: '0.0' });
  });
  it('converts feet and inches to centimetres without rounding', () => {
    expect(feetInchesToCentimetres('5', '7.5')).toBe('171.45');
    expect(() => feetInchesToCentimetres('5', '12')).toThrow();
    expect(() => feetInchesToCentimetres('5', '1.23')).toThrow();
  });
});
