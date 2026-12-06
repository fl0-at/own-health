import * as z from 'zod';

const WeightUnitSchema = z.enum(['kg', 'lb']);
const HeightUnitSchema = z.enum(['cm', 'ft_in']);
const UnitsSourceSchema = z.enum(['default', 'inferred', 'user']);
const SexSchema = z.enum(['female', 'male', 'diverse', 'prefer_not_to_say']);
const VersionSchema = z.number().int().min(1).max(2_147_483_646);
const HeightSchema = z.string().regex(/^(?:[1-9]\d{0,2}(?:\.\d{0,2}[1-9])?|0\.(?:\d{0,2}[1-9]))$/);

export const SettingsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    version: z.number().int().min(1).max(2_147_483_647),
    timeZone: z.string().min(1).max(64),
    weightUnit: WeightUnitSchema,
    heightUnit: HeightUnitSchema,
    unitsSource: UnitsSourceSchema,
  })
  .meta({ id: 'Settings' });

export const SettingsPatchSchema = z
  .discriminatedUnion('mode', [
    z.strictObject({
      mode: z.literal('user'),
      schemaVersion: z.literal(1),
      baseVersion: VersionSchema,
      changes: z
        .strictObject({
          timeZone: z.string().min(1).max(64).optional(),
          weightUnit: WeightUnitSchema.optional(),
          heightUnit: HeightUnitSchema.optional(),
        })
        .refine((value) => Object.keys(value).length > 0),
    }),
    z.strictObject({
      mode: z.literal('infer'),
      schemaVersion: z.literal(1),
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
