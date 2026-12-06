import { describe, expect, it } from 'vitest';

import { ConfigurationError, parseServerConfig } from './env';

const valid = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://ownhealth_app:unit-test-db-password@db:5432/ownhealth',
  OWNHEALTH_ORIGIN: 'https://health.example.test',
  OWNHEALTH_AUTH_SECRET: 'unit-test-secret-0123456789abcdef0123456789',
  OWNHEALTH_RECEIPT_HMAC_KEY: 'a'.repeat(64),
};

function invalidVariables(env: Record<string, string | undefined>): readonly string[] {
  try {
    parseServerConfig(env);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return error.invalidVariables;
    }
    throw error;
  }
  return [];
}

describe('parseServerConfig', () => {
  it('accepts a complete production configuration', () => {
    expect(parseServerConfig(valid)).toEqual({
      databaseUrl: valid.DATABASE_URL,
      origin: 'https://health.example.test',
      authSecret: valid.OWNHEALTH_AUTH_SECRET,
      receiptHmacKey: valid.OWNHEALTH_RECEIPT_HMAC_KEY,
      isProduction: true,
    });
  });

  it('accepts an origin with an explicit non-default port', () => {
    expect(parseServerConfig({ ...valid, OWNHEALTH_ORIGIN: 'https://localhost:8443' }).origin).toBe(
      'https://localhost:8443',
    );
  });

  it('names every missing variable', () => {
    expect(invalidVariables({ NODE_ENV: 'production' })).toEqual([
      'DATABASE_URL',
      'OWNHEALTH_AUTH_SECRET',
      'OWNHEALTH_ORIGIN',
      'OWNHEALTH_RECEIPT_HMAC_KEY',
    ]);
  });

  it('never puts a value into the error', () => {
    let message = '';
    try {
      parseServerConfig({
        ...valid,
        OWNHEALTH_AUTH_SECRET: 'too-short-secret',
        DATABASE_URL: 'mysql://user:hunter2@db/x',
      });
    } catch (error) {
      message = String(error) + JSON.stringify(error);
    }
    expect(message).toContain('OWNHEALTH_AUTH_SECRET');
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('too-short-secret');
    expect(message).not.toContain('hunter2');
  });

  it.each([
    ['plain HTTP in production', 'http://health.example.test'],
    ['plain HTTP on loopback in production', 'http://localhost:3000'],
    ['a trailing slash', 'https://health.example.test/'],
    ['a path', 'https://health.example.test/app'],
    ['embedded credentials', 'https://user:pass@health.example.test'],
    ['the default port spelled out', 'https://health.example.test:443'],
    ['an upper-case host', 'https://Health.Example.Test'],
    ['a wildcard', 'https://*.example.test'],
    ['not a URL', 'health.example.test'],
    ['another scheme', 'ftp://health.example.test'],
  ])('rejects an origin with %s', (_label, origin) => {
    expect(invalidVariables({ ...valid, OWNHEALTH_ORIGIN: origin })).toEqual(['OWNHEALTH_ORIGIN']);
  });

  it('allows plain HTTP only on a loopback host outside production', () => {
    const development = { ...valid, NODE_ENV: 'development' };
    expect(
      parseServerConfig({ ...development, OWNHEALTH_ORIGIN: 'http://localhost:3000' }).origin,
    ).toBe('http://localhost:3000');
    expect(
      invalidVariables({ ...development, OWNHEALTH_ORIGIN: 'http://192.168.1.10:3000' }),
    ).toEqual(['OWNHEALTH_ORIGIN']);
  });

  it('rejects a short auth secret and a non-PostgreSQL database URL', () => {
    expect(invalidVariables({ ...valid, OWNHEALTH_AUTH_SECRET: 'x'.repeat(31) })).toEqual([
      'OWNHEALTH_AUTH_SECRET',
    ]);
    expect(invalidVariables({ ...valid, DATABASE_URL: 'mysql://user@db/x' })).toEqual([
      'DATABASE_URL',
    ]);
  });

  it('requires a separate 32-byte hexadecimal receipt key', () => {
    expect(invalidVariables({ ...valid, OWNHEALTH_RECEIPT_HMAC_KEY: 'a'.repeat(63) })).toEqual([
      'OWNHEALTH_RECEIPT_HMAC_KEY',
    ]);
    expect(invalidVariables({ ...valid, OWNHEALTH_RECEIPT_HMAC_KEY: 'z'.repeat(64) })).toEqual([
      'OWNHEALTH_RECEIPT_HMAC_KEY',
    ]);
  });
});
