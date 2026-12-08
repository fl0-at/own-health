import * as z from 'zod';

const VITAL_SIGN_MIN = 1;
const VITAL_SIGN_MAX = 999;
const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;
const IntegerStringSchema = z.string().regex(/^-?\d+$/);
const VersionSchema = z.number().int().min(1).max(2_147_483_646);

export const BP_ENTRY_REQUEST_MAX_BYTES = 20_000;
export const LocalDateTimeSchema = z.string().regex(LOCAL_DATE_TIME_PATTERN);

export const BloodPressureTrackerSchema = z
  .strictObject({
    id: z.uuid(),
    kind: z.literal('blood_pressure'),
    builtinKey: z.literal('blood_pressure'),
    /** Null unless the user renamed it: clients show the name in the UI language. */
    name: z.string().min(1).max(100).nullable(),
    unit: z.literal('mmHg'),
    version: VersionSchema,
  })
  .meta({ id: 'BloodPressureTracker' });

export type BloodPressureTracker = z.infer<typeof BloodPressureTrackerSchema>;

const BloodPressureValuesSchema = z.strictObject({
  systolicMmhg: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX),
  diastolicMmhg: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX),
  pulseBpm: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX).nullable().optional(),
  note: z.string().max(4000).nullable().optional(),
  arm: z.enum(['left', 'right']).nullable().optional(),
  posture: z.enum(['sitting', 'standing', 'lying']).nullable().optional(),
});

export const CreateBloodPressureEntryRequestSchema = BloodPressureValuesSchema.extend({
  id: z.uuid(),
  measuredAtLocal: LocalDateTimeSchema,
  timeZone: z.string().min(1).max(64),
}).meta({ id: 'CreateBloodPressureEntryRequest' });

const MeasurementTimeCorrectionSchema = z
  .strictObject({
    measuredAtLocal: LocalDateTimeSchema,
    timeZone: z.string().min(1).max(64),
  })
  .meta({
    id: 'MeasurementTimeCorrection',
    description:
      'An explicit correction resolved in the supplied IANA timezone; it replaces the stored instant, original timezone and offset.',
  });

export const UpdateBloodPressureEntryRequestSchema = BloodPressureValuesSchema.extend({
  version: VersionSchema,
  measurementTime: MeasurementTimeCorrectionSchema.optional(),
}).meta({ id: 'UpdateBloodPressureEntryRequest' });

export type CreateBloodPressureEntryRequest = z.infer<typeof CreateBloodPressureEntryRequestSchema>;
export type UpdateBloodPressureEntryRequest = z.infer<typeof UpdateBloodPressureEntryRequestSchema>;

export const BloodPressureEntrySchema = z
  .strictObject({
    id: z.uuid(),
    trackerId: z.uuid(),
    kind: z.literal('blood_pressure'),
    occurredAt: z.iso.datetime(),
    originalTimezone: z.string().min(1).max(64),
    originalUtcOffsetMinutes: z.number().int().min(-720).max(840),
    systolicMmhg: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX),
    diastolicMmhg: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX),
    pulseBpm: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX).nullable(),
    note: z.string().max(4000).nullable(),
    arm: z.enum(['left', 'right']).nullable(),
    posture: z.enum(['sitting', 'standing', 'lying']).nullable(),
    version: VersionSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'BloodPressureEntry' });

export type BloodPressureEntry = z.infer<typeof BloodPressureEntrySchema>;

export const BloodPressureTrackerResponseSchema = z
  .strictObject({ tracker: BloodPressureTrackerSchema })
  .meta({ id: 'BloodPressureTrackerResponse' });

export const EntryListQuerySchema = z
  .strictObject({
    fromDate: z.iso.date().optional(),
    throughDate: z.iso.date().optional(),
    timeZone: z.string().min(1).max(64),
    limit: z
      .string()
      .regex(/^\d{1,3}$/)
      .default('50')
      .transform(Number)
      .pipe(z.number().int().min(1).max(50)),
    cursor: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(512)
      .optional(),
  })
  .refine(({ fromDate, throughDate }) => (fromDate === undefined) === (throughDate === undefined), {
    message: 'fromDate and throughDate must be provided together',
  })
  .meta({ id: 'EntryListQuery' });
export type EntryListQuery = z.infer<typeof EntryListQuerySchema>;

export const DashboardQuerySchema = z
  .strictObject({
    fromDate: z.iso.date(),
    throughDate: z.iso.date(),
    timeZone: z.string().min(1).max(64),
  })
  .meta({ id: 'DashboardQuery' });
export type DashboardQuery = z.infer<typeof DashboardQuerySchema>;

export const EntryListResponseSchema = z
  .strictObject({
    entries: z.array(BloodPressureEntrySchema).max(50),
    nextCursor: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(512)
      .nullable(),
  })
  .meta({ id: 'EntryListResponse' });

export const EntryIdParamsSchema = z.strictObject({ id: z.uuid() });

export const DeleteBloodPressureEntryRequestSchema = z
  .strictObject({ version: VersionSchema })
  .meta({ id: 'DeleteBloodPressureEntryRequest' });
export type DeleteBloodPressureEntryRequest = z.infer<typeof DeleteBloodPressureEntryRequestSchema>;

export const VersionConflictResponseSchema = z
  .strictObject({
    code: z.literal('version_conflict'),
    message: z.string(),
    current: BloodPressureEntrySchema,
  })
  .meta({ id: 'VersionConflictResponse' });

export const ExactMeanSchema = z
  .strictObject({
    sum: IntegerStringSchema,
    sampleCount: z.number().int().min(1),
  })
  .meta({
    id: 'ExactMean',
    description: 'Exact integer sum and sample count; only the UI display string is rounded.',
  });

export const RawBloodPressureChartPointSchema = z
  .strictObject({
    kind: z.literal('reading'),
    id: z.uuid(),
    occurredAt: z.iso.datetime(),
    systolicMmhg: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX),
    diastolicMmhg: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX),
    pulseBpm: z.number().int().min(VITAL_SIGN_MIN).max(VITAL_SIGN_MAX).nullable(),
  })
  .meta({ id: 'RawBloodPressureChartPoint' });

export const DailyBloodPressureChartPointSchema = z
  .strictObject({
    kind: z.literal('daily_average'),
    localDate: z.iso.date(),
    systolicMean: ExactMeanSchema,
    diastolicMean: ExactMeanSchema,
    pulseMean: ExactMeanSchema.nullable(),
  })
  .meta({ id: 'DailyBloodPressureChartPoint' });

export const DashboardResponseSchema = z
  .strictObject({
    fromDate: z.iso.date(),
    throughDate: z.iso.date(),
    timeZone: z.string().min(1).max(64),
    todayIsIncomplete: z.boolean(),
    summary: z.strictObject({
      readingCount: z.number().int().min(0),
      daysWithReadings: z.number().int().min(0),
      latest: BloodPressureEntrySchema.nullable(),
      systolicMean: ExactMeanSchema.nullable(),
      diastolicMean: ExactMeanSchema.nullable(),
      pulseMean: ExactMeanSchema.nullable(),
    }),
    chart: z.strictObject({
      mode: z.enum(['raw', 'daily_average']),
      points: z
        .array(
          z.discriminatedUnion('kind', [
            RawBloodPressureChartPointSchema,
            DailyBloodPressureChartPointSchema,
          ]),
        )
        .max(1000),
    }),
  })
  .meta({ id: 'DashboardResponse' });

export type DashboardResponse = z.infer<typeof DashboardResponseSchema>;
