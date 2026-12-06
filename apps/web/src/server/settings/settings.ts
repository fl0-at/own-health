import 'server-only';

import {
  ProfileSchema,
  SettingsSchema,
  type Profile,
  type ProfilePatch,
  type Settings,
  type SettingsPatch,
} from '@ownhealth/contracts';
import type { Prisma, PrismaClient } from '@ownhealth/database';
import { inferRegionalUnits, isOutsideInputBounds, isSupportedTimeZone } from '@ownhealth/domain';

import { DiaryServiceError } from '../diary/errors';
import { log } from '../logging/logger';

export class SettingsConflict extends Error {
  constructor(readonly current: Settings | Profile) {
    super('version_conflict');
  }
}

function settingsDto(row: {
  settingsSchemaVersion: number;
  version: number;
  timeZone: string;
  weightUnit: string;
  heightUnit: string;
  unitsSource: string;
}): Settings {
  return SettingsSchema.parse({
    schemaVersion: row.settingsSchemaVersion,
    version: row.version,
    timeZone: row.timeZone,
    weightUnit: row.weightUnit,
    heightUnit: row.heightUnit,
    unitsSource: row.unitsSource,
  });
}

function profileDto(row: {
  profileSchemaVersion: number;
  version: number;
  heightCm: Prisma.Decimal | null;
  sex: string | null;
}): Profile {
  return ProfileSchema.parse({
    schemaVersion: row.profileSchemaVersion,
    version: row.version,
    heightCm: row.heightCm?.toString() ?? null,
    sex: row.sex,
  });
}

export async function getSettings(db: PrismaClient, ownerId: string): Promise<Settings> {
  const row = await db.userSettings.findUniqueOrThrow({ where: { ownerId } });
  return settingsDto(row);
}

export async function getProfile(db: PrismaClient, ownerId: string): Promise<Profile> {
  const row = await db.userProfile.findUniqueOrThrow({ where: { ownerId } });
  return profileDto(row);
}

function preferredLanguages(acceptLanguage: string | null): string[] {
  return (acceptLanguage ?? '')
    .split(',')
    .map((item, index) => {
      const [tag = '', ...parameters] = item.trim().split(';');
      const quality =
        parameters.length === 0 ? 1 : Number(parameters[0]?.trim().replace(/^q=/i, ''));
      return { tag, quality, index };
    })
    .filter(({ tag, quality }) => tag !== '*' && tag !== '' && quality > 0 && quality <= 1)
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map(({ tag }) => tag);
}

/**
 * Best-effort unit inference after a successful sign-in. It writes only when an
 * explicit region tag is present and the units source is still default. It never
 * throws, so it cannot change the sign-in response; failures are logged without
 * the header, units or owner.
 */
export async function inferSettingsOnLogin(
  db: PrismaClient,
  ownerId: string,
  acceptLanguage: string | null,
): Promise<void> {
  try {
    const units = inferRegionalUnits(preferredLanguages(acceptLanguage));
    if (!units) return;
    await db.userSettings.updateMany({
      where: { ownerId, unitsSource: 'default' },
      data: { ...units, unitsSource: 'inferred', version: { increment: 1 } },
    });
  } catch (error) {
    log('warn', 'settings.inference.failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
  }
}

const SELECTABLE_ZONE =
  /^(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/|^UTC$/;

/**
 * The zones a user can choose: names both PostgreSQL (which draws the day boundaries) and
 * Node (which resolves wall times) know. Browsers report ICU names, often old aliases that
 * the database image does not ship, so the list comes from here, not from the browser.
 */
export async function listSelectableTimeZones(db: PrismaClient): Promise<string[]> {
  const rows = await db.$queryRaw<{ name: string }[]>`
    SELECT name FROM pg_timezone_names ORDER BY name
  `;
  return rows
    .map((row) => row.name)
    .filter((name) => SELECTABLE_ZONE.test(name) && isSupportedTimeZone(name));
}

export async function patchSettings(
  db: PrismaClient,
  ownerId: string,
  input: SettingsPatch,
): Promise<Settings> {
  if (input.mode === 'user' && input.changes.timeZone !== undefined) {
    const zone = input.changes.timeZone;
    if (!isSupportedTimeZone(zone)) throw new DiaryServiceError('invalid_time_zone', 400);
    const found = await db.$queryRaw<{ supported: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = ${zone}) AS supported
    `;
    if (!found[0]?.supported) throw new DiaryServiceError('invalid_time_zone', 400);
  }
  const rows = await db.userSettings.updateManyAndReturn({
    where: {
      ownerId,
      version: input.baseVersion,
      ...(input.mode === 'infer' ? { unitsSource: 'default' } : {}),
    },
    data: {
      ...(input.mode === 'user' && input.changes.timeZone !== undefined
        ? { timeZone: input.changes.timeZone }
        : {}),
      ...(input.changes.weightUnit !== undefined ? { weightUnit: input.changes.weightUnit } : {}),
      ...(input.changes.heightUnit !== undefined ? { heightUnit: input.changes.heightUnit } : {}),
      // A time-zone-only save is not a units choice.
      ...(input.mode === 'infer'
        ? { unitsSource: 'inferred' }
        : input.changes.weightUnit !== undefined || input.changes.heightUnit !== undefined
          ? { unitsSource: 'user' }
          : {}),
      version: { increment: 1 },
    },
  });
  if (!rows[0]) throw new SettingsConflict(await getSettings(db, ownerId));
  return settingsDto(rows[0]);
}

export async function patchProfile(
  db: PrismaClient,
  ownerId: string,
  input: ProfilePatch,
): Promise<Profile> {
  if (
    input.changes.heightCm &&
    isOutsideInputBounds(input.changes.heightCm, '50', '250') &&
    !input.confirmUnusualValue
  ) {
    throw new DiaryServiceError('unusual_value_confirmation_required', 400);
  }
  const rows = await db.userProfile.updateManyAndReturn({
    where: { ownerId, version: input.baseVersion },
    data: {
      ...(input.changes.heightCm !== undefined ? { heightCm: input.changes.heightCm } : {}),
      ...(input.changes.sex !== undefined ? { sex: input.changes.sex } : {}),
      version: { increment: 1 },
    },
  });
  if (!rows[0]) throw new SettingsConflict(await getProfile(db, ownerId));
  return profileDto(rows[0]);
}
