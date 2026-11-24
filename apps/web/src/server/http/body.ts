import 'server-only';

export type JsonBodyResult =
  | { readonly ok: true; readonly value: unknown }
  | {
      readonly ok: false;
      readonly error: 'unsupported_media_type' | 'payload_too_large' | 'invalid_request';
    };

function isJsonContentType(value: string | null): boolean {
  return value !== null && value.split(';', 1)[0]?.trim().toLowerCase() === 'application/json';
}

/**
 * Reads a JSON request body with a hard size limit. The limit is enforced on
 * the bytes actually received, not only on the declared Content-Length.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<JsonBodyResult> {
  if (!isJsonContentType(request.headers.get('content-type'))) {
    return { ok: false, error: 'unsupported_media_type' };
  }

  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null && Number(declaredLength) > maxBytes) {
    return { ok: false, error: 'payload_too_large' };
  }
  if (!request.body) {
    return { ok: false, error: 'invalid_request' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return { ok: false, error: 'payload_too_large' };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, error: 'invalid_request' };
  }
}
