import type { Translator } from '../i18n/formatters';
import type { SeriesKey } from './dashboard-data';

/**
 * Every series draws in the one data colour (`dataInk`) and is told apart by
 * marker shape and mean-line style, so no reading of the chart depends on colour
 * vision. The Android app mirrors this table.
 */
export interface SeriesStyle {
  readonly key: SeriesKey;
  readonly unit: 'mmHg' | 'bpm';
  readonly marker: 'triangle' | 'circle' | 'diamond';
  readonly meanLine: 'dashed' | 'dotted';
}

export const SERIES: Readonly<Record<SeriesKey, SeriesStyle>> = {
  systolic: { key: 'systolic', unit: 'mmHg', marker: 'triangle', meanLine: 'dashed' },
  diastolic: { key: 'diastolic', unit: 'mmHg', marker: 'circle', meanLine: 'dotted' },
  pulse: { key: 'pulse', unit: 'bpm', marker: 'diamond', meanLine: 'dashed' },
};

/** The series name and, for the legend, how its marker looks in words. */
export function seriesText(
  key: SeriesKey,
  t: Translator,
): { readonly label: string; readonly marker: string } {
  switch (key) {
    case 'systolic':
      return { label: t('chart.series.systolic.label'), marker: t('chart.series.systolic.marker') };
    case 'diastolic':
      return {
        label: t('chart.series.diastolic.label'),
        marker: t('chart.series.diastolic.marker'),
      };
    case 'pulse':
      return { label: t('chart.series.pulse.label'), marker: t('chart.series.pulse.marker') };
  }
}
