import { describe, expect, it } from 'vitest';

import { LoginRequestSchema, LoginResponseSchema, SessionResponseSchema } from './auth';
import { HealthResponseSchema } from './health';
import { ProblemSchema } from './problem';

describe('LoginRequestSchema', () => {
  it('accepts an e-mail and a password', () => {
    expect(
      LoginRequestSchema.safeParse({ email: 'user@example.test', password: 'x' }).success,
    ).toBe(true);
  });

  it.each([
    [{ email: 'not-an-email', password: 'x' }],
    [{ email: 'user@example.test', password: '' }],
    [{ email: 'user@example.test', password: 'x'.repeat(129) }],
    [{ email: 'user@example.test' }],
    [{ email: 'user@example.test', password: 'x', rememberMe: true }],
    [{ email: 'user@example.test', password: 12345678 }],
    [null],
    ['user@example.test'],
  ])('rejects %j', (input) => {
    expect(LoginRequestSchema.safeParse(input).success).toBe(false);
  });
});

describe('response schemas', () => {
  const user = {
    id: '3f2b8c1e-6d1a-4f0e-9a57-0d6c2b1a9e11',
    email: 'user@example.test',
    name: 'Example User',
  };

  it('reject unknown properties such as a session token', () => {
    expect(LoginResponseSchema.safeParse({ user }).success).toBe(true);
    expect(LoginResponseSchema.safeParse({ user, token: 'secret' }).success).toBe(false);
    expect(
      SessionResponseSchema.safeParse({
        user,
        session: { expiresAt: '2030-01-01T00:00:00.000Z', token: 'secret' },
      }).success,
    ).toBe(false);
  });

  it('accept the documented session shape', () => {
    expect(
      SessionResponseSchema.safeParse({
        user,
        session: { expiresAt: '2030-01-01T00:00:00.000Z' },
      }).success,
    ).toBe(true);
  });

  it('keep health and problem bodies minimal', () => {
    expect(HealthResponseSchema.safeParse({ status: 'ok' }).success).toBe(true);
    expect(HealthResponseSchema.safeParse({ status: 'ok', version: '1' }).success).toBe(false);
    expect(ProblemSchema.safeParse({ code: 'unauthenticated', message: 'x' }).success).toBe(true);
    expect(ProblemSchema.safeParse({ code: 'made_up', message: 'x' }).success).toBe(false);
  });
});
