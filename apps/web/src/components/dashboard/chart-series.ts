import type { SeriesKey } from './dashboard-data';

/**
 * Every series is told apart by marker shape and mean-line style as well as
 * colour, so no reading of the chart depends on colour vision. The Android
 * app mirrors this table.
 */
export interface SeriesStyle {
  readonly key: SeriesKey;
  readonly label: string;
  readonly unit: 'mmHg' | 'bpm';
  readonly marker: 'triangle' | 'circle' | 'diamond';
  /** How the marker is described in the legend's text. */
  readonly markerText: string;
  readonly meanLine: 'dashed' | 'dotted';
}

export const SERIES: Readonly<Record<SeriesKey, SeriesStyle>> = {
  systolic: {
    key: 'systolic',
    label: 'Systolic',
    unit: 'mmHg',
    marker: 'triangle',
    markerText: 'filled triangles',
    meanLine: 'dashed',
  },
  diastolic: {
    key: 'diastolic',
    label: 'Diastolic',
    unit: 'mmHg',
    marker: 'circle',
    markerText: 'hollow circles',
    meanLine: 'dotted',
  },
  pulse: {
    key: 'pulse',
    label: 'Pulse',
    unit: 'bpm',
    marker: 'diamond',
    markerText: 'filled diamonds',
    meanLine: 'dashed',
  },
};
