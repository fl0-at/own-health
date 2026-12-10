import * as z from 'zod';

import { LocalDateTimeSchema } from './diary';

const VersionSchema = z.number().int().min(1).max(2_147_483_646);
const StoredVersionSchema = z.number().int().min(1).max(2_147_483_647);
const IntegerValueSchema = z.number().int().min(0).max(2_147_483_647);
const VitalSignSchema = z.number().int().min(1).max(999);
const DecimalSchema = z.string().regex(/^(?!-0$)-?(?:0|[1-9]\d{0,11})(?:\.\d{0,5}[1-9])?$/);

export const EntryValuesSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('blood_pressure'),
      schemaVersion: z.literal(1),
      values: z.strictObject({
        systolicMmhg: VitalSignSchema,
        diastolicMmhg: VitalSignSchema,
        pulseBpm: VitalSignSchema.nullable(),
        arm: z.enum(['left', 'right']).nullable(),
        posture: z.enum(['sitting', 'standing', 'lying']).nullable(),
      }),
    }),
    z.strictObject({
      kind: z.literal('numeric'),
      schemaVersion: z.literal(1),
      values: z.strictObject({ value: DecimalSchema }),
    }),
    z.strictObject({
      kind: z.literal('count'),
      schemaVersion: z.literal(1),
      values: z.strictObject({ count: IntegerValueSchema }),
    }),
    z.strictObject({
      kind: z.literal('duration'),
      schemaVersion: z.literal(1),
      values: z.strictObject({ seconds: IntegerValueSchema }),
    }),
  ])
  .meta({ id: 'EntryValues' });

const EntryValuesInputSchema = z.discriminatedUnion('kind', [
  EntryValuesSchema.options[0].extend({
    values: EntryValuesSchema.options[0].shape.values.extend({
      pulseBpm: VitalSignSchema.nullish().transform((value) => value ?? null),
      arm: z
        .enum(['left', 'right'])
        .nullish()
        .transform((value) => value ?? null),
      posture: z
        .enum(['sitting', 'standing', 'lying'])
        .nullish()
        .transform((value) => value ?? null),
    }),
  }),
  EntryValuesSchema.options[1],
  EntryValuesSchema.options[2],
  EntryValuesSchema.options[3],
]);

export const MeasurementTimeSchema = z.strictObject({
  measuredAtLocal: LocalDateTimeSchema,
  timeZone: z.string().min(1).max(64),
});

const MutationCommon = {
  mutationId: z.uuid(),
  entityId: z.uuid(),
};

const CreatePayloadSchema = z.strictObject({
  data: EntryValuesInputSchema,
  measurementTime: MeasurementTimeSchema,
  confirmUnusualValue: z
    .boolean()
    .nullish()
    .transform((value) => value ?? false),
  note: z
    .string()
    .max(4000)
    .nullish()
    .transform((value) => value ?? null),
  measurementSessionId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});

const UpdatePayloadSchema = z.strictObject({
  data: EntryValuesInputSchema,
  measurementTime: MeasurementTimeSchema.nullish().transform((value) => value ?? undefined),
  confirmUnusualValue: z
    .boolean()
    .nullish()
    .transform((value) => value ?? false),
  note: z
    .string()
    .max(4000)
    .nullish()
    .transform((value) => value ?? null),
  measurementSessionId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});

export const EntryMutationSchema = z
  .discriminatedUnion('operation', [
    z.strictObject({
      ...MutationCommon,
      operation: z.literal('create'),
      baseVersion: z.null(),
      payload: CreatePayloadSchema,
    }),
    z.strictObject({
      ...MutationCommon,
      operation: z.literal('update'),
      baseVersion: VersionSchema,
      payload: UpdatePayloadSchema,
    }),
    z.strictObject({
      ...MutationCommon,
      operation: z.literal('delete'),
      baseVersion: VersionSchema,
      payload: z.null(),
    }),
  ])
  .meta({ id: 'EntryMutation' });

export type EntryMutation = z.infer<typeof EntryMutationSchema>;

export const MutationResultSchema = z
  .strictObject({
    entryId: z.uuid(),
    resultingVersion: StoredVersionSchema,
    outcome: z.enum(['created', 'updated', 'deleted']),
  })
  .meta({ id: 'MutationResult' });
export type MutationResult = z.infer<typeof MutationResultSchema>;

export const GenericEntrySchema = z
  .strictObject({
    id: z.uuid(),
    trackerId: z.uuid(),
    data: EntryValuesSchema,
    occurredAt: z.iso.datetime(),
    originalTimezone: z.string().min(1).max(64),
    originalUtcOffsetMinutes: z.number().int().min(-720).max(840),
    note: z.string().max(4000).nullable(),
    measurementSessionId: z.uuid().nullable(),
    version: StoredVersionSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Entry' });
export type GenericEntry = z.infer<typeof GenericEntrySchema>;

export const GenericEntryListQuerySchema = z
  .strictObject({
    trackerId: z.uuid().optional(),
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
  .refine(({ fromDate, throughDate }) => (fromDate === undefined) === (throughDate === undefined));
export type GenericEntryListQuery = z.infer<typeof GenericEntryListQuerySchema>;

export const GenericEntryListResponseSchema = z
  .strictObject({
    entries: z.array(GenericEntrySchema).max(50),
    nextCursor: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(512)
      .nullable(),
  })
  .meta({ id: 'GenericEntryListResponse' });

export const GenericTrackerSchema = z
  .strictObject({
    id: z.uuid(),
    kind: z.enum(['blood_pressure', 'numeric', 'count', 'duration']),
    builtinKey: z
      .enum(['blood_pressure', 'cigarettes', 'weight', 'sleep_duration', 'coffee'])
      .nullable(),
    /** Null only for a built-in tracker: clients show its name in the UI language. */
    name: z.string().min(1).max(100).nullable(),
    unit: z.string().min(1).max(32).nullable(),
    displayPrecision: z.number().int().min(0).max(6).nullable(),
    inputMin: DecimalSchema.nullable(),
    inputMax: DecimalSchema.nullable(),
    configSchemaVersion: z.number().int().min(1),
    archivedAt: z.iso.datetime().nullable(),
    version: StoredVersionSchema,
  })
  .meta({ id: 'Tracker' });
export type GenericTracker = z.infer<typeof GenericTrackerSchema>;

export const TrackerListResponseSchema = z
  .strictObject({
    trackers: z.array(GenericTrackerSchema),
  })
  .meta({ id: 'TrackerListResponse' });

const TrackerConfigurationSchema = z.strictObject({
  /** Null keeps a built-in tracker's localised name; custom trackers need a name. */
  name: z.string().trim().min(1).max(100).nullable(),
  unit: z
    .string()
    .min(1)
    .max(32)
    .nullish()
    .transform((value) => value ?? null),
  displayPrecision: z
    .number()
    .int()
    .min(0)
    .max(6)
    .nullish()
    .transform((value) => value ?? null),
  inputMin: DecimalSchema.nullish().transform((value) => value ?? null),
  inputMax: DecimalSchema.nullish().transform((value) => value ?? null),
});

const TrackerCreateFields = {
  kind: z.enum(['numeric', 'count', 'duration']),
  configSchemaVersion: z.literal(1),
};

/*
 * Two strict alternatives rather than a refinement, so the OpenAPI document rejects what
 * the endpoint rejects: a custom tracker needs a name; only a built-in may omit it.
 */
const TrackerCreatePayloadSchema = z.union([
  TrackerConfigurationSchema.extend({
    ...TrackerCreateFields,
    name: z.string().trim().min(1).max(100),
    builtinKey: z
      .null()
      .optional()
      .transform(() => null),
  }).meta({ description: 'A custom tracker: the name is required.' }),
  TrackerConfigurationSchema.extend({
    ...TrackerCreateFields,
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((value) => value ?? null),
    builtinKey: z.enum(['cigarettes', 'weight', 'coffee']),
  }).meta({
    description:
      'A built-in tracker: an omitted or null name is stored as null and shown in the UI language.',
  }),
]);

export const TrackerMutationSchema = z
  .discriminatedUnion('operation', [
    z.strictObject({
      mutationId: z.uuid(),
      entityId: z.uuid(),
      operation: z.literal('create'),
      baseVersion: z.null(),
      payload: TrackerCreatePayloadSchema,
    }),
    z.strictObject({
      mutationId: z.uuid(),
      entityId: z.uuid(),
      operation: z.literal('update'),
      baseVersion: VersionSchema,
      payload: TrackerConfigurationSchema.extend({ archived: z.boolean() }),
    }),
  ])
  .meta({ id: 'TrackerMutation' });
export type TrackerMutation = z.infer<typeof TrackerMutationSchema>;

export const TrackerMutationResultSchema = z
  .strictObject({
    trackerId: z.uuid(),
    resultingVersion: StoredVersionSchema,
    outcome: z.enum(['created', 'updated']),
  })
  .meta({ id: 'TrackerMutationResult' });
export type TrackerMutationResult = z.infer<typeof TrackerMutationResultSchema>;

export const TrackerVersionConflictSchema = z
  .strictObject({
    code: z.literal('version_conflict'),
    message: z.string(),
    current: GenericTrackerSchema,
  })
  .meta({ id: 'TrackerVersionConflict' });

export const GenericVersionConflictSchema = z
  .strictObject({
    code: z.literal('version_conflict'),
    message: z.string(),
    current: GenericEntrySchema.nullable(),
    deleted: z.boolean(),
    currentVersion: StoredVersionSchema,
  })
  .meta({ id: 'GenericVersionConflict' });
