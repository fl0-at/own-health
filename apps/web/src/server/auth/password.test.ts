import { describe, expect, it } from 'vitest';

import { ARGON2ID_PARAMETERS, hashPassword, verifyPassword } from './password';

const password = 'OH-TEST-PW-unit-test-password';

describe('password hashing', () => {
  it('produces an Argon2id PHC string with the documented parameters', async () => {
    const hash = await hashPassword(password);
    const { memoryCost, timeCost, parallelism } = ARGON2ID_PARAMETERS;
    expect(hash.startsWith(`$argon2id$v=19$m=${memoryCost},t=${timeCost},p=${parallelism}$`)).toBe(
      true,
    );
    expect(hash).not.toContain(password);
  });

  it('meets the OWASP minimum for Argon2id (19 MiB, 2 iterations)', () => {
    expect(ARGON2ID_PARAMETERS.memoryCost).toBeGreaterThanOrEqual(19_456);
    expect(ARGON2ID_PARAMETERS.timeCost).toBeGreaterThanOrEqual(2);
  });

  it('salts every hash', async () => {
    expect(await hashPassword(password)).not.toBe(await hashPassword(password));
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword(password);
    expect(await verifyPassword({ hash, password })).toBe(true);
    expect(await verifyPassword({ hash, password: `${password}x` })).toBe(false);
    expect(await verifyPassword({ hash, password: '' })).toBe(false);
  });

  it.each([
    ['an empty hash', ''],
    ['plain text', password],
    ['a truncated hash', '$argon2id$v=19$m=65536,t=3,p=1$'],
    [
      'another Argon2 variant',
      '$argon2i$v=19$m=65536,t=3,p=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
    ],
    ['a bcrypt hash', '$2b$12$abcdefghijklmnopqrstuuJ3Yk3pF0mYQe8mQ8mYQe8mQ8mYQe8mQ'],
  ])('fails closed for %s', async (_label, hash) => {
    expect(await verifyPassword({ hash, password })).toBe(false);
  });
});
