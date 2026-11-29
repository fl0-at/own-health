import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { API_V1_PATHS } from '@ownhealth/contracts';

import { closeTestDb, login, request, testDb } from '../support/app';
import { TEST_PASSWORD_MARKER } from '../support/constants';

/**
 * Runs on a database that has only had the migrations applied. Verifies that
 * a fresh deployment has no account and no default credentials, and that the
 * administrative CLI is the only way to create the account.
 */

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = path.join(webDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');

interface CliResult {
  readonly code: number;
  readonly output: string;
}

function runCli(args: readonly string[], stdin = ''): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [tsx, '--conditions=react-server', 'src/cli/admin.ts', ...args],
      { cwd: webDir, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
    child.once('error', reject);
    child.once('exit', (code) => resolve({ code: code ?? 1, output }));
    child.stdin.end(stdin);
  });
}

const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
const password = `${TEST_PASSWORD_MARKER}${randomUUID()}`;
let migratedCounts: readonly number[];

beforeAll(async () => {
  migratedCounts = await Promise.all([
    testDb().user.count(),
    testDb().account.count(),
    testDb().session.count(),
  ]);
});

beforeEach(async () => {
  await testDb().tracker.deleteMany();
  await testDb().user.deleteMany();
});

afterAll(async () => {
  await closeTestDb();
});

describe('fresh deployment', () => {
  it('has no account after the migrations', () => {
    expect(migratedCounts).toEqual([0, 0, 0]);
  });

  it.each([
    ['admin@example.com', 'admin'],
    ['admin@example.com', 'password'],
    ['admin@ownhealth.local', 'ownhealth'],
    ['user@example.com', 'changeme'],
  ])('rejects the default-looking credentials %s / %s', async (defaultEmail, defaultPassword) => {
    const response = await login({ email: defaultEmail, password: defaultPassword });
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe('administrative CLI', () => {
  it('does not reset or revoke when no credential account exists', async () => {
    const reset = await runCli(['reset-password', '--password-stdin'], `${password}\n`);
    const revoke = await runCli(['revoke-sessions']);

    expect(reset.code).toBe(1);
    expect(reset.output).toContain('No credential account exists');
    expect(revoke.code).toBe(1);
    expect(revoke.output).toContain('No credential account exists');
    expect(await testDb().user.count()).toBe(0);
  });

  it('refuses a password below the minimum length and creates nothing', async () => {
    const result = await runCli(
      ['create-user', '--email', email, '--name', 'Owner', '--password-stdin'],
      `${TEST_PASSWORD_MARKER}\n`,
    );
    expect(result.code).toBe(1);
    expect(result.output).toContain('No account was created');
    expect(await testDb().user.count()).toBe(0);
  });

  it('refuses an empty password', async () => {
    const result = await runCli(
      ['create-user', '--email', email, '--name', 'Owner', '--password-stdin'],
      '',
    );
    expect(result.code).toBe(1);
    expect(await testDb().user.count()).toBe(0);
  });

  it('does not accept a password as a command-line argument', async () => {
    const result = await runCli([
      'create-user',
      '--email',
      email,
      '--name',
      'Owner',
      '--password',
      password,
    ]);
    expect(result.code).toBe(1);
    expect(result.output).not.toContain(password);
    expect(await testDb().user.count()).toBe(0);
  });

  it('refuses an invalid e-mail address', async () => {
    const result = await runCli(
      ['create-user', '--email', 'not-an-email', '--name', 'Owner', '--password-stdin'],
      `${password}\n`,
    );
    expect(result.code).toBe(1);
    expect(await testDb().user.count()).toBe(0);
  });

  it('creates the account and stores an Argon2id hash, never the password', async () => {
    const result = await runCli(
      ['create-user', '--email', email, '--name', 'Owner', '--password-stdin'],
      `${password}\n`,
    );
    expect(result.output).toContain(`Created account ${email}`);
    expect(result.code).toBe(0);
    expect(result.output).not.toContain(password);

    const user = await testDb().user.findUniqueOrThrow({
      where: { email },
      include: { accounts: true },
    });
    expect(user.name).toBe('Owner');
    expect(user.accounts).toHaveLength(1);
    const [account] = user.accounts;
    expect(account?.providerId).toBe('credential');
    // PHC string with the parameters documented in ADR 0003.
    expect(account?.password).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(account?.password).not.toContain(password);
    // Creating an account does not sign anyone in.
    expect(await testDb().session.count()).toBe(0);
    expect(
      await testDb().tracker.count({
        where: { ownerId: user.id, kind: 'blood_pressure', builtinKey: 'blood_pressure' },
      }),
    ).toBe(1);
  });

  describe('with an independently created account', () => {
    beforeEach(async () => {
      const result = await runCli(
        ['create-user', '--email', email, '--name', 'Owner', '--password-stdin'],
        `${password}\n`,
      );
      expect(result.code).toBe(0);
    });

    it('lets the created account sign in', async () => {
      const response = await login({ email, password });
      expect(response.status).toBe(200);
    });

    it('resets the password and revokes existing browser sessions', async () => {
      const oldLogin = await login({ email, password });
      expect(oldLogin.status).toBe(200);
      const oldCookie = oldLogin.headers.getSetCookie()[0]?.split(';', 1)[0];
      if (!oldCookie) throw new Error('Password reset setup did not set a session cookie.');
      expect((await request(API_V1_PATHS.authSession, { cookie: oldCookie })).status).toBe(200);
      const sessionsBefore = await testDb().session.count();
      const replacementPassword = `${TEST_PASSWORD_MARKER}${randomUUID()}`;
      const result = await runCli(
        ['reset-password', '--password-stdin'],
        `${replacementPassword}\n`,
      );

      expect(result.code).toBe(0);
      expect(result.output).toContain(`Revoked ${sessionsBefore} browser session(s).`);
      expect(result.output).not.toContain(replacementPassword);
      expect(await testDb().session.count()).toBe(0);
      expect((await request(API_V1_PATHS.authSession, { cookie: oldCookie })).status).toBe(401);
      expect((await login({ email, password })).status).toBe(401);
      expect((await login({ email, password: replacementPassword })).status).toBe(200);
    });

    it('revokes active sessions from the administrative CLI', async () => {
      const activeLogin = await login({ email, password });
      const cookie = activeLogin.headers.getSetCookie()[0]?.split(';', 1)[0];
      expect(activeLogin.status).toBe(200);
      if (!cookie) throw new Error('Session revocation setup did not set a session cookie.');
      expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(200);
      expect(await testDb().session.count()).toBe(1);

      const result = await runCli(['revoke-sessions']);
      expect(result.code).toBe(0);
      expect(result.output).toBe('Revoked 1 browser session(s).\n');
      expect(await testDb().session.count()).toBe(0);
      expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(401);
      const repeated = await runCli(['revoke-sessions']);
      expect(repeated.code).toBe(0);
      expect(repeated.output).toBe('Revoked 0 browser session(s).\n');
    });

    it.each([['--all'], ['--email', email]])(
      'rejects unsupported revocation scope %s without revoking a session',
      async (...args) => {
        const activeLogin = await login({ email, password });
        expect(activeLogin.status).toBe(200);
        const cookie = activeLogin.headers.getSetCookie()[0]?.split(';', 1)[0];
        if (!cookie) throw new Error('Scope rejection setup did not set a session cookie.');
        expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(200);
        const result = await runCli(['revoke-sessions', ...args]);
        expect(result.code).toBe(1);
        expect(result.output).toContain('Invalid arguments.\n\nUsage:\n');
        expect(result.output).not.toContain(email);
        expect(result.output).not.toContain(password);
        expect(result.output).not.toContain(cookie);
        expect(await testDb().session.count()).toBe(1);
        expect((await request(API_V1_PATHS.authSession, { cookie })).status).toBe(200);
      },
    );

    it('refuses to create a second account', async () => {
      const result = await runCli(
        [
          'create-user',
          '--email',
          `second-${randomUUID().slice(0, 8)}@example.test`,
          '--name',
          'Second',
          '--password-stdin',
        ],
        `${password}\n`,
      );
      expect(result.code).toBe(1);
      expect(result.output).toContain('An account already exists');
      expect(await testDb().user.count()).toBe(1);
    });
  });

  it('prints usage for an unknown command', async () => {
    const result = await runCli(['reset-everything']);
    expect(result.code).toBe(1);
    expect(result.output).toContain(
      'Usage:\n' +
        '  admin create-user [--email <email>] [--name <name>] [--password-stdin]\n' +
        '  admin reset-password [--password-stdin]\n' +
        '  admin revoke-sessions\n',
    );
  });
});
