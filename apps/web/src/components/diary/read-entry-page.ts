import { GenericEntryListResponseSchema, ProblemSchema } from '@ownhealth/contracts';

import { DIARY_MESSAGES } from './diary-messages';

export class HistoryLoadError extends Error {
  constructor(
    message: string,
    readonly sessionExpired = false,
  ) {
    super(message);
  }
}

/** Validates a private entry-list response; failures never become an empty list. */
export async function readEntryPage(response: Response) {
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const problem = ProblemSchema.safeParse(body);
    if (response.status === 401 || (problem.success && problem.data.code === 'unauthenticated')) {
      throw new HistoryLoadError(DIARY_MESSAGES.historySessionExpired, true);
    }
    throw new HistoryLoadError(
      problem.success && problem.data.code === 'date_range_too_large'
        ? DIARY_MESSAGES.dateRangeTooLarge
        : DIARY_MESSAGES.historyFailed,
    );
  }
  const body: unknown = await response.json().catch(() => null);
  const result = GenericEntryListResponseSchema.safeParse(body);
  if (!result.success) throw new HistoryLoadError(DIARY_MESSAGES.historyInvalid);
  return result.data;
}
