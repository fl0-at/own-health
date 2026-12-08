import type { ZodType } from 'zod';

import { problemKey, uiMessage, type UiMessage } from '../i18n/ui-message';

/** A failed settings or profile request, named by a catalogue message. */
export class ResourceFailure extends Error {
  readonly expired: boolean;

  constructor(readonly uiMessage: UiMessage) {
    super(uiMessage.key);
    this.expired = uiMessage.sessionExpired === true;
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
      ? uiMessage('settings.error.sessionExpired', undefined, true)
      : uiMessage('settings.error.requestFailed'),
  );
}

/**
 * Like `responseFailure`, but names the API problem: a rejected time zone gets its own
 * guidance, other problems their code's message.
 */
export async function saveFailure(response: Response) {
  if (response.status === 401) return responseFailure(response);
  const key = problemKey(await response.json().catch(() => null));
  if (key === 'errors.invalid_time_zone')
    return new ResourceFailure(uiMessage('settings.error.invalidTimeZone'));
  return key ? new ResourceFailure(uiMessage(key)) : responseFailure(response);
}
