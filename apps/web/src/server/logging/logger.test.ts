import { afterEach, describe, expect, it, vi } from 'vitest';

import { log } from './logger';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('log', () => {
  it('writes one JSON line with only allow-listed fields', () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    // Extra properties (as an untyped caller might pass) must not be logged.
    const fields = {
      route: '/api/v1/auth/login',
      status: 401,
      password: 'OH-TEST-PW-must-not-be-logged',
      cookie: 'session_token=must-not-be-logged',
      email: 'someone@example.test',
    };
    log('warn', 'auth.login.rejected', fields);

    expect(write).toHaveBeenCalledTimes(1);
    const line = String(write.mock.calls[0]?.[0]);
    expect(line.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(['event', 'level', 'route', 'status', 'time']);
    expect(parsed).toMatchObject({
      level: 'warn',
      event: 'auth.login.rejected',
      route: '/api/v1/auth/login',
      status: 401,
    });
    expect(line).not.toContain('must-not-be-logged');
    expect(line).not.toContain('@example.test');
  });
});
