import { GenericEntryListResponseSchema } from '@ownhealth/contracts';

import { problemKey, uiMessage, type UiMessage } from '../i18n/ui-message';

export class HistoryLoadError extends Error {
  readonly sessionExpired: boolean;

  constructor(readonly uiMessage: UiMessage) {
    super(uiMessage.key);
    this.sessionExpired = uiMessage.sessionExpired === true;
  }
}

/** Validates a private entry-list response; failures never become an empty list. */
export async function readEntryPage(response: Response) {
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const key = problemKey(body);
    if (response.status === 401 || key === 'errors.unauthenticated') {
      throw new HistoryLoadError(uiMessage('diary.history.sessionExpired', undefined, true));
    }
    throw new HistoryLoadError(
      uiMessage(
        key === 'errors.date_range_too_large' ? 'diary.dateRangeTooLarge' : 'diary.history.failed',
      ),
    );
  }
  const body: unknown = await response.json().catch(() => null);
  const result = GenericEntryListResponseSchema.safeParse(body);
  if (!result.success) throw new HistoryLoadError(uiMessage('diary.history.invalid'));
  return result.data;
}
