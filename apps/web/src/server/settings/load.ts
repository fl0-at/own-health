import 'server-only';

import type { Loaded } from '@/settings-data';
import { getDb } from '../db';
import { log } from '../logging/logger';
import { getProfile, getSettings } from './settings';

export async function loadSettings(ownerId: string) {
  return load(() => getSettings(getDb(), ownerId), '/settings');
}

export async function loadProfile(ownerId: string) {
  return load(() => getProfile(getDb(), ownerId), '/profile');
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
