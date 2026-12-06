import 'server-only';

import * as z from 'zod';

/**
 * Validated server configuration. Read lazily at request time so that
 * `next build` needs no secrets and one image can be configured at start-up.
 */
export interface ServerConfig {
  /** Connection string of the least-privilege runtime role. */
  readonly databaseUrl: string;
  /** Public origin of the application, e.g. `https://localhost:8443`. */
  readonly origin: string;
  readonly authSecret: string;
  readonly receiptHmacKey: string;
  readonly isProduction: boolean;
}

/** Thrown with variable names only; values are never included. */
export class ConfigurationError extends Error {
  constructor(readonly invalidVariables: readonly string[]) {
    super(`Invalid or missing configuration: ${invalidVariables.join(', ')}`);
    this.name = 'ConfigurationError';
  }
}

const EnvSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(?:ql)?:\/\/\S+$/),
  OWNHEALTH_ORIGIN: z.string().min(1),
  OWNHEALTH_AUTH_SECRET: z.string().min(32),
  OWNHEALTH_RECEIPT_HMAC_KEY: z.string().regex(/^[0-9a-f]{64}$/),
});

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// A plain DNS name or IPv4 address, or a bracketed IPv6 address. Wildcards and
// other pattern characters are rejected: the authentication library would
// interpret them as origin patterns.
const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
const IPV6_HOST = /^\[[0-9a-f:.]+\]$/;

function isValidOrigin(value: string, isProduction: boolean): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  // Exactly an origin: no path, query, fragment, credentials or trailing slash.
  if (url.origin !== value) {
    return false;
  }
  if (!HOSTNAME.test(url.hostname) && !IPV6_HOST.test(url.hostname)) {
    return false;
  }
  if (url.protocol === 'https:') {
    return true;
  }
  // Plain HTTP is accepted only for local development on a loopback host.
  return url.protocol === 'http:' && !isProduction && LOOPBACK_HOSTS.has(url.hostname);
}

export function parseServerConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const isProduction = env['NODE_ENV'] === 'production';
  const parsed = EnvSchema.safeParse(env);
  const invalid = new Set<string>();

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      invalid.add(String(issue.path[0]));
    }
  }
  const origin = env['OWNHEALTH_ORIGIN'];
  if (origin !== undefined && !isValidOrigin(origin, isProduction)) {
    invalid.add('OWNHEALTH_ORIGIN');
  }
  if (!parsed.success || invalid.size > 0) {
    throw new ConfigurationError([...invalid].sort());
  }

  return {
    databaseUrl: parsed.data.DATABASE_URL,
    origin: parsed.data.OWNHEALTH_ORIGIN,
    authSecret: parsed.data.OWNHEALTH_AUTH_SECRET,
    receiptHmacKey: parsed.data.OWNHEALTH_RECEIPT_HMAC_KEY,
    isProduction,
  };
}

let cached: ServerConfig | undefined;

export function getServerConfig(): ServerConfig {
  cached ??= parseServerConfig(process.env);
  return cached;
}
