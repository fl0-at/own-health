import * as z from 'zod';

import { DashboardResponseSchema, ExactMeanSchema } from './diary';
import { EntryValuesSchema, GenericTrackerSchema } from './entries';

const CountSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const AggregateDecimalSchema = z.string().regex(/^(?!-0$)-?(?:0|[1-9]\d*)(?:\.\d{0,5}[1-9])?$/);
const DecimalMeanSchema = z.strictObject({
  sum: AggregateDecimalSchema,
  sampleCount: CountSchema.min(1),
});

export const TrackerSummarySchema = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('blood_pressure'),
      count: CountSchema,
      latest: EntryValuesSchema.options[0].nullable(),
      systolicMean: ExactMeanSchema.nullable(),
      diastolicMean: ExactMeanSchema.nullable(),
      pulseMean: ExactMeanSchema.nullable(),
    }),
    z.strictObject({
      kind: z.literal('numeric'),
      count: CountSchema,
      latest: EntryValuesSchema.options[1].nullable(),
      mean: DecimalMeanSchema.nullable(),
      minimum: AggregateDecimalSchema.nullable(),
      maximum: AggregateDecimalSchema.nullable(),
    }),
    z.strictObject({
      kind: z.literal('count'),
      count: CountSchema,
      total: z.string().regex(/^\d+$/),
    }),
    z.strictObject({
      kind: z.literal('duration'),
      count: CountSchema,
      total: z.string().regex(/^\d+$/),
    }),
  ])
  .meta({ id: 'TrackerSummary' });

const SummaryCardSchema = z
  .strictObject({ tracker: GenericTrackerSchema, summary: TrackerSummarySchema })
  .refine((value) => value.tracker.kind === value.summary.kind);

const RangeFields = {
  fromDate: z.iso.date(),
  throughDate: z.iso.date(),
  timeZone: z.string().min(1).max(64),
};

export const TrackerOverviewResponseSchema = z
  .strictObject({
    ...RangeFields,
    trackers: z.array(SummaryCardSchema),
  })
  .meta({
    id: 'TrackerOverviewResponse',
    description: 'Summary-only active trackers from one owner-scoped repeatable-read snapshot.',
  });

const DailyPointSchema = z.discriminatedUnion('observed', [
  z.strictObject({
    localDate: z.iso.date(),
    observed: z.literal(false),
    sampleCount: z.literal(0),
    summary: z.null(),
  }),
  z
    .strictObject({
      localDate: z.iso.date(),
      observed: z.literal(true),
      sampleCount: CountSchema.min(1),
      summary: TrackerSummarySchema,
    })
    .refine((value) => value.sampleCount === value.summary.count),
]);

export const TrackerDetailResponseSchema = z
  .union([
    z
      .strictObject({
        ...RangeFields,
        tracker: GenericTrackerSchema,
        summary: TrackerSummarySchema,
        chart: z.discriminatedUnion('mode', [
          z.strictObject({
            mode: z.literal('raw'),
            points: z
              .array(
                z.strictObject({
                  id: z.uuid(),
                  occurredAt: z.iso.datetime(),
                  data: EntryValuesSchema.options[1],
                }),
              )
              .max(1000),
          }),
          z.strictObject({ mode: z.literal('daily'), points: z.array(DailyPointSchema).max(365) }),
        ]),
      })
      .refine(
        (value) =>
          value.tracker.kind === value.summary.kind &&
          value.tracker.kind !== 'blood_pressure' &&
          (value.chart.mode !== 'raw' || value.tracker.kind === 'numeric'),
      ),
    z
      .strictObject({
        ...RangeFields,
        tracker: GenericTrackerSchema,
        dashboard: DashboardResponseSchema,
      })
      .refine((value) => value.tracker.kind === 'blood_pressure'),
  ])
  .meta({
    id: 'TrackerDetailResponse',
    description:
      'Summary and chart/table points from the same repeatable-read snapshot. BP retains its compatible dashboard shape.',
  });

export type TrackerOverviewResponse = z.infer<typeof TrackerOverviewResponseSchema>;
export type TrackerDetailResponse = z.infer<typeof TrackerDetailResponseSchema>;
