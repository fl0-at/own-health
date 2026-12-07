export const DIARY_MESSAGES = {
  ambiguousLocalTime: 'That local time occurs twice when clocks change. Choose a different time.',
  nonexistentLocalTime:
    'That local time did not occur when clocks changed. Choose a different time.',
  invalidTimeZone:
    'The time zone could not be used. Check the time zone in Settings and on this device, then try again.',
  unauthenticated:
    'Your session expired. The entered values are still here; sign in again and retry.',
  dateRangeTooLarge: 'The selected date range is too large.',
  historySessionExpired: 'Your session expired. Sign in again in a new tab, then retry.',
  historyFailed: 'History could not be loaded. Retry.',
  historyInvalid: 'History could not be read because the server returned an invalid response.',
  historyUnreachable: 'The server could not be reached. History is not shown as empty.',
} as const;

export function isSessionExpiredMessage(message: string): boolean {
  return message.startsWith('Your session expired');
}
