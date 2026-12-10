import * as z from 'zod';

const WeightUnitSchema = z.enum(['kg', 'lb']);
const HeightUnitSchema = z.enum(['cm', 'ft_in']);
const UnitsSourceSchema = z.enum(['default', 'inferred', 'user']);
const LocaleSourceSchema = z.enum(['default', 'inferred', 'user']);
/** Well-formed BCP 47 tag; the server also requires a catalogue for it (ADR 0012). */
export const LocaleTagSchema = z
  .string()
  .min(2)
  .max(35)
  .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/);
const SexSchema = z.enum(['female', 'male', 'diverse', 'prefer_not_to_say']);
const VersionSchema = z.number().int().min(1).max(2_147_483_646);
const HeightSchema = z.string().regex(/^(?:[1-9]\d{0,2}(?:\.\d{0,2}[1-9])?|0\.(?:\d{0,2}[1-9]))$/);

export const SettingsSchema = z
  .strictObject({
    schemaVersion: z.literal(2),
    version: z.number().int().min(1).max(2_147_483_647),
    timeZone: z.string().min(1).max(64),
    weightUnit: WeightUnitSchema,
    heightUnit: HeightUnitSchema,
    unitsSource: UnitsSourceSchema,
    locale: LocaleTagSchema.meta({
      description: 'UI language. Meaningful only when localeSource is not default.',
    }),
    localeSource: LocaleSourceSchema,
  })
  .meta({ id: 'Settings' });

const UnitChangeFields = {
  timeZone: z.string().min(1).max(64).optional(),
  weightUnit: WeightUnitSchema.optional(),
  heightUnit: HeightUnitSchema.optional(),
};
const hasChanges = (value: object) => Object.keys(value).length > 0;

/*
 * The alternatives are separate strict objects rather than refinements, so the OpenAPI
 * document rejects what the endpoint rejects: language changes only with schemaVersion 2,
 * and never `locale` together with `localeSource`.
 */
const UserSettingsPatchSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject({
    mode: z.literal('user'),
    schemaVersion: z.literal(1),
    baseVersion: VersionSchema,
    changes: z
      .strictObject(UnitChangeFields)
      .refine(hasChanges)
      .meta({ description: 'Version 1 changes cannot change the language.' }),
  }),
  z.strictObject({
    mode: z.literal('user'),
    schemaVersion: z.literal(2),
    baseVersion: VersionSchema,
    changes: z.union([
      z
        .strictObject({ ...UnitChangeFields, locale: LocaleTagSchema.optional() })
        .refine(hasChanges)
        .meta({ description: 'Units, time zone and an optional chosen language.' }),
      z
        .strictObject({
          ...UnitChangeFields,
          localeSource: z.literal('default'),
        })
        .meta({ description: 'Forget the chosen language and follow the browser again.' }),
    ]),
  }),
]);

export const SettingsPatchSchema = z
  .discriminatedUnion('mode', [
    UserSettingsPatchSchema,
    z.strictObject({
      mode: z.literal('infer'),
      schemaVersion: z.union([z.literal(1), z.literal(2)]),
      baseVersion: VersionSchema,
      changes: z.strictObject({
        weightUnit: WeightUnitSchema,
        heightUnit: HeightUnitSchema,
      }),
    }),
  ])
  .meta({ id: 'SettingsPatch' });

export const ProfileSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    version: z.number().int().min(1).max(2_147_483_647),
    heightCm: HeightSchema.nullable(),
    sex: SexSchema.nullable(),
  })
  .meta({ id: 'Profile' });

export const ProfilePatchSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    baseVersion: VersionSchema,
    changes: z
      .strictObject({
        heightCm: HeightSchema.nullable().optional(),
        sex: SexSchema.nullable().optional(),
      })
      .refine((value) => Object.keys(value).length > 0),
    confirmUnusualValue: z.boolean().optional(),
  })
  .meta({ id: 'ProfilePatch' });

export const SettingsConflictSchema = z.strictObject({
  code: z.literal('version_conflict'),
  message: z.string(),
  current: SettingsSchema,
});
export const ProfileConflictSchema = z.strictObject({
  code: z.literal('version_conflict'),
  message: z.string(),
  current: ProfileSchema,
});

export type Settings = z.infer<typeof SettingsSchema>;
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>;
export type Profile = z.infer<typeof ProfileSchema>;
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;
