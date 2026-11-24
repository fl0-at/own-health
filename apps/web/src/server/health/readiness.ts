import 'server-only';

import { getDb } from '../db';

const READINESS_TIMEOUT_MS = 2000;

/** True when the database answers a trivial query within the timeout. */
export async function isDatabaseReady(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), READINESS_TIMEOUT_MS);
  });
  try {
    const query = getDb().$queryRaw`SELECT 1`.then(() => true as const).catch(() => false as const);
    return await Promise.race([query, timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
