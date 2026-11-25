import 'server-only';

import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USER_NAME_MAX_LENGTH,
} from '@ownhealth/contracts';
import type { PrismaClient } from '@ownhealth/database';
import * as z from 'zod';

import type { ServerConfig } from '../config/env';
import { createAuth } from './auth';
import { hashPassword } from './password';

/**
 * Administrative account creation. Reachable only in-process (administrative
 * CLI and tests); there is no HTTP endpoint for it.
 */

export const NewAccountSchema = z.strictObject({
  email: z.email().max(EMAIL_MAX_LENGTH),
  name: z.string().trim().min(1).max(USER_NAME_MAX_LENGTH),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export type NewAccount = z.infer<typeof NewAccountSchema>;

export class AccountExistsError extends Error {
  constructor() {
    super('An account already exists. OwnHealth v1 serves one person.');
    this.name = 'AccountExistsError';
  }
}

export class AccountNotFoundError extends Error {
  constructor() {
    super('No credential account exists.');
    this.name = 'AccountNotFoundError';
  }
}

export class InvalidAccountError extends Error {
  constructor(readonly fields: readonly string[]) {
    super(`Invalid account details: ${fields.join(', ')}`);
    this.name = 'InvalidAccountError';
  }
}

export interface CreateAccountOptions {
  /**
   * Allow creating an account when one already exists. The CLI never sets
   * this; tests use it to verify isolation between two owners.
   */
  readonly allowAdditional?: boolean;
}

export async function createAccount(
  db: PrismaClient,
  config: ServerConfig,
  input: unknown,
  options: CreateAccountOptions = {},
): Promise<{ id: string; email: string }> {
  const parsed = NewAccountSchema.safeParse(input);
  if (!parsed.success) {
    throw new InvalidAccountError([
      ...new Set(parsed.error.issues.map((issue) => String(issue.path[0]))),
    ]);
  }

  if (!options.allowAdditional && (await db.user.count()) > 0) {
    throw new AccountExistsError();
  }

  const auth = createAuth({ db, config, allowSignUp: true });
  const result = await auth.api.signUpEmail({
    body: {
      email: parsed.data.email.toLowerCase(),
      name: parsed.data.name,
      password: parsed.data.password,
    },
  });
  return { id: result.user.id, email: result.user.email };
}

export async function resetAccountPassword(db: PrismaClient, input: unknown): Promise<number> {
  const parsed = NewAccountSchema.shape.password.safeParse(input);
  if (!parsed.success) {
    throw new InvalidAccountError(['password']);
  }
  const passwordHash = await hashPassword(parsed.data);

  return db.$transaction(async (transaction) => {
    const account = await transaction.account.findFirst({
      where: { providerId: 'credential' },
      select: { id: true, userId: true },
    });
    if (!account) {
      throw new AccountNotFoundError();
    }

    await transaction.account.update({
      where: { id: account.id },
      data: { password: passwordHash },
    });
    const { count } = await transaction.session.deleteMany({
      where: { userId: account.userId },
    });
    return count;
  });
}

export async function revokeAccountSessions(db: PrismaClient): Promise<number> {
  const account = await db.account.findFirst({
    where: { providerId: 'credential' },
    select: { userId: true },
  });
  if (!account) {
    throw new AccountNotFoundError();
  }

  const { count } = await db.session.deleteMany({ where: { userId: account.userId } });
  return count;
}
