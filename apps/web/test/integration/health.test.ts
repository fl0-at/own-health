import { API_V1_PATHS, HealthResponseSchema, NO_STORE_CACHE_CONTROL } from '@ownhealth/contracts';
import { describe, expect, it } from 'vitest';

import { request } from '../support/app';

describe.each([API_V1_PATHS.healthLive, API_V1_PATHS.healthReady])('GET %s', (path) => {
  it('reports ok without authentication and without any detail', async () => {
    const response = await request(path);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(NO_STORE_CACHE_CONTROL);

    const text = await response.text();
    // Exactly this body: no version, host name, dependency or timing data.
    expect(text).toBe('{"status":"ok"}');
    expect(HealthResponseSchema.parse(JSON.parse(text))).toEqual({ status: 'ok' });
  });

  it('does not set cookies or reveal the server software', async () => {
    const response = await request(path);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get('x-powered-by')).toBeNull();
    expect(response.headers.get('server')).toBeNull();
  });
});
