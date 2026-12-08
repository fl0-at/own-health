import 'server-only';

import { cache } from 'react';

import type { Loaded } from '@/settings-data';
import { getDb } from '../db';
import { log } from '../logging/logger';
import { getProfile, getSettings, listSelectableTimeZones } from './settings';

/** React's per-request memoisation: the root and app layouts share one read. */
export const loadSettings = cache(async (ownerId: string) => {
  return load(() => getSettings(getDb(), ownerId), '/settings');
});

export async function loadProfile(ownerId: string) {
  return load(() => getProfile(getDb(), ownerId), '/profile');
}

/** Holds no user data. On failure the Settings page still lists the saved zone. */
export async function loadTimeZoneChoices(): Promise<readonly string[]> {
  return (await load(() => listSelectableTimeZones(getDb()), '/settings')).value ?? [];
}

async function load<T>(read: () => Promise<T>, route: string): Promise<Loaded<T>> {
  try {
    return { value: await read(), error: null };
  } catch (error) {
    log('error', 'request.failed', {
      route,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return { value: null, error: 'Loading failed. Your data is not shown.' };
  }
}
