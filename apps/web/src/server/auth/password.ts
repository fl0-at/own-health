import 'server-only';

import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id parameters (docs/adr/0003). Memory is in KiB. These exceed the
 * OWASP minimum (19 MiB, t=2, p=1); benchmark on the deployment host before
 * raising them. Parameters are stored in each PHC string, so changing them
 * here does not invalidate existing hashes.
 */
export const ARGON2ID_PARAMETERS = {
  // `Algorithm.Argon2id`. The package exports an ambient const enum, which
  // cannot be referenced under `isolatedModules`.
  algorithm: 2,
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 1,
  outputLen: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2ID_PARAMETERS);
}

export async function verifyPassword(input: { hash: string; password: string }): Promise<boolean> {
  // Only Argon2id hashes are accepted; anything else fails closed.
  if (!input.hash.startsWith('$argon2id$')) {
    return false;
  }
  try {
    return await verify(input.hash, input.password);
  } catch {
    return false;
  }
}
