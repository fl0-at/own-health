import type { ZodType } from 'zod';

export class ResourceFailure extends Error {
  constructor(
    message: string,
    readonly expired = false,
  ) {
    super(message);
  }
}

export async function readResource<T>(path: string, schema: ZodType<T>): Promise<T> {
  const response = await fetch(path, { cache: 'no-store' });
  if (!response.ok) throw responseFailure(response);
  return schema.parse(await response.json());
}

export function responseFailure(response: Response) {
  return new ResourceFailure(
    response.status === 401
      ? 'Your session has expired. Sign in in another tab, then retry.'
      : 'The request failed. Your typed values have been kept; retry when ready.',
    response.status === 401,
  );
}

/** Like `responseFailure`, but names a rejected time zone instead of a generic failure. */
export async function saveFailure(response: Response) {
  if (response.status === 400) {
    const problem: unknown = await response.json().catch(() => null);
    if (
      problem &&
      typeof problem === 'object' &&
      'code' in problem &&
      problem.code === 'invalid_time_zone'
    )
      return new ResourceFailure(
        'The server does not recognise this time zone. Nothing was saved; choose another time zone.',
      );
  }
  return responseFailure(response);
}
