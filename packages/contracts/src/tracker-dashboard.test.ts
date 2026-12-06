import { describe, expect, it } from 'vitest';
import {
  TrackerSummarySchema,
  TrackerDetailResponseSchema,
  TrackerOverviewResponseSchema,
} from './tracker-dashboard';
import { buildOpenApiDocument } from './openapi';
import { API_V1_PATHS } from './paths';

describe('tracker aggregation contracts', () => {
  it('accepts unbounded exact aggregate sums, but rejects floating-point wire values', () => {
    expect(
      TrackerSummarySchema.safeParse({
        kind: 'numeric',
        count: 1001,
        latest: null,
        mean: { sum: '1000999999999999.998999', sampleCount: 1001 },
        minimum: '-0.000001',
        maximum: '999999999999.999999',
      }).success,
    ).toBe(true);
    expect(
      TrackerSummarySchema.safeParse({ kind: 'count', count: 2, total: 4294967294 }).success,
    ).toBe(false);
    expect(
      TrackerSummarySchema.safeParse({ kind: 'duration', count: 2, total: '4294967294' }).success,
    ).toBe(true);
  });
  it('overview is summary-only and both routes are described in OpenAPI', () => {
    const empty = {
      fromDate: '2026-03-29',
      throughDate: '2026-03-30',
      timeZone: 'Europe/Vienna',
      trackers: [],
    };
    expect(TrackerOverviewResponseSchema.safeParse(empty).success).toBe(true);
    expect(TrackerOverviewResponseSchema.safeParse({ ...empty, chart: {} }).success).toBe(false);
    expect(TrackerDetailResponseSchema.safeParse(empty).success).toBe(false);
    const document = buildOpenApiDocument();
    expect(document.paths?.[API_V1_PATHS.trackerOverview]?.get).toBeDefined();
    expect(document.paths?.[API_V1_PATHS.trackerDetail]?.get).toBeDefined();
  });
});
