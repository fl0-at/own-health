/**
 * OwnHealth administrative CLI.
 *
 *   admin create-user [--email <email>] [--name <name>] [--password-stdin]
 *   admin reset-password [--password-stdin]
 *   admin revoke-sessions
 *
 * Creates the single account of a deployment. There is no public
 * registration and no default account: until this command has run, nobody can
 * sign in.
 *
 * The password is never accepted as a command-line argument or environment
 * variable (both leak through process listings and shell history). It is
 * typed at a hidden prompt, or read from standard input with --password-stdin.
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ownhealth/contracts';
import { createPrismaClient } from '@ownhealth/database';

import {
  AccountExistsError,
  AccountNotFoundError,
  createAccount,
  InvalidAccountError,
  resetAccountPassword,
  revokeAccountSessions,
} from '@/server/auth/accounts';
import { ConfigurationError, getServerConfig } from '@/server/config/env';

const USAGE = `Usage:
  admin create-user [--email <email>] [--name <name>] [--password-stdin]
  admin reset-password [--password-stdin]
  admin revoke-sessions

Passwords are typed at a hidden prompt, or read from standard input when
--password-stdin is given. A password is never taken from arguments or the environment.
Resetting a password also revokes all browser sessions.

Required environment: DATABASE_URL, OWNHEALTH_ORIGIN, OWNHEALTH_AUTH_SECRET, OWNHEALTH_RECEIPT_HMAC_KEY
`;

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function readAllStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function ask(question: string): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

/** Prompts on a terminal without echoing the typed characters. */
async function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (!muted) {
        process.stdout.write(chunk);
      }
      callback();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  try {
    const answer = prompt.question(question);
    muted = true;
    const value = await answer;
    process.stdout.write('\n');
    return value;
  } finally {
    prompt.close();
  }
}

async function readPassword(fromStdin: boolean): Promise<string> {
  if (fromStdin) {
    // One line; a trailing newline from `echo` or a file is not part of the password.
    return (await readAllStdin()).replace(/\r?\n$/, '');
  }
  if (!process.stdin.isTTY) {
    fail('No terminal available for the password prompt. Use --password-stdin.');
  }
  const password = await askHidden(
    `Password (${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters): `,
  );
  const confirmation = await askHidden('Repeat password: ');
  if (password !== confirmation) {
    fail('The passwords do not match. No account was created.');
  }
  return password;
}

async function createUser(args: string[]): Promise<void> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        email: { type: 'string' },
        name: { type: 'string' },
        'password-stdin': { type: 'boolean', default: false },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch {
    // Unknown options (for example an attempt to pass --password) end here.
    fail(`Invalid arguments.\n\n${USAGE}`);
  }
  const passwordFromStdin = values['password-stdin'];

  if (passwordFromStdin && (values.email === undefined || values.name === undefined)) {
    fail(
      '--password-stdin requires --email and --name, because standard input carries the password.',
    );
  }

  let config;
  try {
    config = getServerConfig();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      fail(error.message);
    }
    throw error;
  }

  const email = values.email ?? (await ask('E-mail: '));
  const name = values.name ?? (await ask('Display name: '));
  const password = await readPassword(passwordFromStdin);

  const db = createPrismaClient(config.databaseUrl, { poolSize: 2 });
  try {
    const account = await createAccount(db, config, { email, name, password });
    process.stdout.write(`Created account ${account.email}\n`);
  } catch (error) {
    if (error instanceof AccountExistsError || error instanceof InvalidAccountError) {
      fail(`${error.message}\nNo account was created.`);
    }
    // Do not print the error itself: it may contain the submitted values.
    fail(
      `Account creation failed (${error instanceof Error ? error.name : 'unknown error'}). ` +
        'Check that the database is reachable and migrated.',
    );
  } finally {
    await db.$disconnect();
  }
}

async function resetPassword(args: string[]): Promise<void> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: { 'password-stdin': { type: 'boolean', default: false } },
      strict: true,
      allowPositionals: false,
    }));
  } catch {
    fail(`Invalid arguments.\n\n${USAGE}`);
  }

  let config;
  try {
    config = getServerConfig();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      fail(error.message);
    }
    throw error;
  }

  const password = await readPassword(values['password-stdin']);
  const db = createPrismaClient(config.databaseUrl, { poolSize: 2 });
  try {
    const revokedSessions = await resetAccountPassword(db, password);
    process.stdout.write(`Password reset. Revoked ${revokedSessions} browser session(s).\n`);
  } catch (error) {
    if (error instanceof AccountNotFoundError || error instanceof InvalidAccountError) {
      fail(error.message);
    }
    fail(
      `Password reset failed (${error instanceof Error ? error.name : 'unknown error'}). ` +
        'Check that the database is reachable and migrated.',
    );
  } finally {
    await db.$disconnect();
  }
}

async function revokeSessions(args: string[]): Promise<void> {
  try {
    parseArgs({ args, options: {}, strict: true, allowPositionals: false });
  } catch {
    fail(`Invalid arguments.\n\n${USAGE}`);
  }
  let config;
  try {
    config = getServerConfig();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      fail(error.message);
    }
    throw error;
  }

  const db = createPrismaClient(config.databaseUrl, { poolSize: 2 });
  try {
    const revokedSessions = await revokeAccountSessions(db);
    process.stdout.write(`Revoked ${revokedSessions} browser session(s).\n`);
  } catch (error) {
    if (error instanceof AccountNotFoundError) {
      fail(error.message);
    }
    fail(
      `Session revocation failed (${error instanceof Error ? error.name : 'unknown error'}). ` +
        'Check that the database is reachable and migrated.',
    );
  } finally {
    await db.$disconnect();
  }
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'create-user') {
    await createUser(rest);
    return;
  }
  if (command === 'reset-password') {
    await resetPassword(rest);
    return;
  }
  if (command === 'revoke-sessions') {
    await revokeSessions(rest);
    return;
  }
  process.stdout.write(USAGE);
  process.exit(command === undefined || command === 'help' || command === '--help' ? 0 : 1);
}

main().catch((error: unknown) => {
  fail(`Unexpected failure (${error instanceof Error ? error.name : 'unknown error'}).`);
});
