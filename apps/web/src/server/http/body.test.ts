import { describe, expect, it } from 'vitest';

import { readJsonBody } from './body';

function post(body: BodyInit | null, headers: Record<string, string> = {}): Request {
  return new Request('https://health.example.test/api/v1/auth/login', {
    method: 'POST',
    headers,
    body,
  });
}

const json = { 'content-type': 'application/json' };

describe('readJsonBody', () => {
  it('parses a JSON body', async () => {
    expect(await readJsonBody(post('{"a":1}', json), 100)).toEqual({ ok: true, value: { a: 1 } });
  });

  it('accepts a charset parameter and any letter case', async () => {
    const result = await readJsonBody(
      post('{}', { 'content-type': 'Application/JSON; charset=utf-8' }),
      100,
    );
    expect(result.ok).toBe(true);
  });

  it.each([
    ['no content type', {}],
    ['a form', { 'content-type': 'application/x-www-form-urlencoded' }],
    ['plain text', { 'content-type': 'text/plain' }],
    ['a JSON look-alike', { 'content-type': 'application/jsonp' }],
  ])('rejects %s as unsupported media type', async (_label, headers) => {
    expect(await readJsonBody(post('{}', headers), 100)).toEqual({
      ok: false,
      error: 'unsupported_media_type',
    });
  });

  it('rejects a body larger than the limit even when Content-Length is absent or wrong', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"a":"'));
        controller.enqueue(new TextEncoder().encode('x'.repeat(200)));
        controller.enqueue(new TextEncoder().encode('"}'));
        controller.close();
      },
    });
    const request = new Request('https://health.example.test/', {
      method: 'POST',
      headers: { ...json, 'content-length': '10' },
      body: stream,
      // Required by Node for streamed request bodies.
      duplex: 'half',
    } as RequestInit);
    expect(await readJsonBody(request, 100)).toEqual({ ok: false, error: 'payload_too_large' });
  });

  it('rejects a declared length above the limit without reading the body', async () => {
    const request = post('{}', { ...json, 'content-length': '5000' });
    expect(await readJsonBody(request, 100)).toEqual({ ok: false, error: 'payload_too_large' });
  });

  it.each([
    ['malformed JSON', '{"a":'],
    ['an empty body', ''],
    ['invalid UTF-8', new Uint8Array([0x7b, 0x22, 0xff, 0x22, 0x7d])],
  ])('rejects %s as an invalid request', async (_label, body) => {
    const result = await readJsonBody(post(body, json), 100);
    expect(result).toEqual({ ok: false, error: 'invalid_request' });
  });
});
