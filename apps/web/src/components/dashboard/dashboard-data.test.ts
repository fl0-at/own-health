import type { DashboardResponse } from '@ownhealth/contracts';
import { describe, expect, it } from 'vitest';

import {
  chartAxisFor,
  chartDataFor,
  meanLineValue,
  readingsPerDay,
  seriesExtremes,
  valueAxis,
} from './dashboard-data';

function rawDashboard(points: DashboardResponse['chart']['points']): DashboardResponse {
  return {
    fromDate: '2026-03-01',
    throughDate: '2026-03-05',
    timeZone: 'Europe/Vienna',
    todayIsIncomplete: false,
    summary: {
      readingCount: points.length,
      daysWithReadings: 0,
      latest: null,
      systolicMean: null,
      diastolicMean: null,
      pulseMean: null,
    },
    chart: { mode: 'raw', points },
  };
}

function reading(id: string, occurredAt: string, systolic: number, pulse: number | null = null) {
  return {
    kind: 'reading' as const,
    id,
    occurredAt,
    systolicMmhg: systolic,
    diastolicMmhg: systolic - 40,
    pulseBpm: pulse,
  };
}

describe('dashboard derivations', () => {
  it('spans the whole selected range in local time, whatever the data', () => {
    const axis = chartAxisFor(rawDashboard([]));
    expect(axis.domain).toEqual([
      Date.parse('2026-02-28T23:00:00.000Z'),
      Date.parse('2026-03-05T23:00:00.000Z'),
    ]);
    expect(axis.ticks[0]).toBe(axis.domain[0]);
    expect(axis.includeYear).toBe(false);
  });

  it('counts readings per local date, including days without any', () => {
    const dashboard = rawDashboard([
      // 23:30 UTC on 1 March is already 2 March in Vienna.
      reading('00000000-0000-4000-8000-000000000001', '2026-03-01T23:30:00.000Z', 120),
      reading('00000000-0000-4000-8000-000000000002', '2026-03-02T08:00:00.000Z', 124),
      reading('00000000-0000-4000-8000-000000000003', '2026-03-05T08:00:00.000Z', 118),
    ]);
    expect(readingsPerDay(dashboard)).toEqual([
      { localDate: '2026-03-01', count: 0 },
      { localDate: '2026-03-02', count: 2 },
      { localDate: '2026-03-03', count: 0 },
      { localDate: '2026-03-04', count: 0 },
      { localDate: '2026-03-05', count: 1 },
    ]);
  });

  it('uses daily sample counts and exact mean text for aggregated points', () => {
    const dashboard: DashboardResponse = {
      ...rawDashboard([]),
      chart: {
        mode: 'daily_average',
        points: [
          {
            kind: 'daily_average',
            localDate: '2026-03-03',
            systolicMean: { sum: '361', sampleCount: 3 },
            diastolicMean: { sum: '240', sampleCount: 3 },
            pulseMean: null,
          },
        ],
      },
    };
    expect(readingsPerDay(dashboard).map((day) => day.count)).toEqual([0, 0, 3, 0, 0]);
    const [datum] = chartDataFor(dashboard);
    expect(datum?.x).toBe(Date.parse('2026-03-02T23:00:00.000Z'));
    expect(datum?.text).toEqual({ systolic: '120.3', diastolic: '80.0', pulse: null });
    expect(seriesExtremes(dashboard, 'systolic')).toEqual({ lowest: '120.3', highest: '120.3' });
    expect(seriesExtremes(dashboard, 'pulse')).toBeNull();
  });

  it('reports exact extremes of raw readings and skips missing pulse', () => {
    const dashboard = rawDashboard([
      reading('00000000-0000-4000-8000-000000000001', '2026-03-02T08:00:00.000Z', 131, 70),
      reading('00000000-0000-4000-8000-000000000002', '2026-03-03T08:00:00.000Z', 117),
    ]);
    expect(seriesExtremes(dashboard, 'systolic')).toEqual({ lowest: '117', highest: '131' });
    expect(seriesExtremes(dashboard, 'pulse')).toEqual({ lowest: '70', highest: '70' });
  });

  it('pads the value axis onto round steps and handles a single value', () => {
    expect(valueAxis([])).toEqual({ domain: [0, 10], ticks: [0, 5, 10] });
    expect(valueAxis([120])).toEqual({ domain: [115, 125], ticks: [115, 120, 125] });
    expect(valueAxis([2])).toEqual({ domain: [0, 10], ticks: [0, 5, 10] });
    // Pulse between 59 and 77: steps of 5 would need seven intervals, so 10.
    expect(valueAxis([59, 77])).toEqual({ domain: [50, 90], ticks: [50, 60, 70, 80, 90] });
    expect(valueAxis([71, 134])).toEqual({
      domain: [60, 160],
      ticks: [60, 80, 100, 120, 140, 160],
    });
  });

  it('draws a mean line only for two or more samples', () => {
    expect(meanLineValue(null)).toBeNull();
    expect(meanLineValue({ sum: '120', sampleCount: 1 })).toBeNull();
    expect(meanLineValue({ sum: '250', sampleCount: 2 })).toBe(125);
  });
});
