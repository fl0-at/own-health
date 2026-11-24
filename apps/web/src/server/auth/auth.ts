import 'server-only';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@ownhealth/contracts';
import type { PrismaClient } from '@ownhealth/database';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';

import type { ServerConfig } from '../config/env';
import { getServerConfig } from '../config/env';
import { getDb } from '../db';
import { log } from '../logging/logger';
import { SESSION_COOKIE_PREFIX } from '../../session-cookie';
import { hashPassword, verifyPassword } from './password';

/**
 * Path prefix of the library's own HTTP endpoints. It is NOT mounted as a
 * route: the only reachable authentication endpoints are the explicit
 * /api/v1/auth handlers, which dispatch to the library in-process.
 */
export const INTERNAL_AUTH_BASE_PATH = '/internal/auth';

/** Header in which the reverse proxy passes the client address (it overwrites any client value). */
export const CLIENT_IP_HEADER = 'x-ownhealth-client-ip';

export const SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 7;
const SESSION_REFRESH_AFTER_SECONDS = 60 * 60 * 24;

export interface CreateAuthOptions {
  readonly db: PrismaClient;
  readonly config: ServerConfig;
  /**
   * Enables the library's sign-up operation. Only the administrative CLI sets
   * this, and it calls the operation in-process. The web application always
   * runs with sign-up disabled.
   */
  readonly allowSignUp: boolean;
}

export function createAuth({ db, config, allowSignUp }: CreateAuthOptions) {
  return betterAuth({
    appName: 'OwnHealth',
    baseURL: config.origin,
    basePath: INTERNAL_AUTH_BASE_PATH,
    secret: config.authSecret,
    database: prismaAdapter(db, { provider: 'postgresql' }),

    emailAndPassword: {
      enabled: true,
      disableSignUp: !allowSignUp,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      password: { hash: hashPassword, verify: verifyPassword },
    },

    session: {
      expiresIn: SESSION_LIFETIME_SECONDS,
      updateAge: SESSION_REFRESH_AFTER_SECONDS,
      // Every request checks the session row, so logout and revocation take
      // effect immediately. No session data is cached in a cookie.
      cookieCache: { enabled: false },
    },

    advanced: {
      cookiePrefix: SESSION_COOKIE_PREFIX,
      useSecureCookies: config.origin.startsWith('https://'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },

    rateLimit: {
      enabled: true,
      storage: 'memory',
      window: 60,
      max: 120,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
      },
    },

    telemetry: { enabled: false },

    logger: {
      level: 'error',
      disableColors: true,
      // Library messages and arguments can contain e-mail addresses, so only
      // the fact that the library reported a problem is recorded.
      log: (level) => {
        if (level === 'error') {
          log('error', 'auth.library');
        }
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalRef = globalThis as typeof globalThis & { __ownhealthAuth?: Auth };

/** The web application's auth instance. Public sign-up is disabled. */
export function getAuth(): Auth {
  globalRef.__ownhealthAuth ??= createAuth({
    db: getDb(),
    config: getServerConfig(),
    allowSignUp: false,
  });
  return globalRef.__ownhealthAuth;
}
