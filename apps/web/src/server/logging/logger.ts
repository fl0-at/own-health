import 'server-only';

/**
 * Structured operational logging to stdout.
 *
 * Only an allow-listed set of primitive fields can be logged. There is
 * deliberately no way to pass a request, headers, a body, an error object or
 * free text: credentials, session identifiers and health payloads must never
 * reach the logs.
 */
export interface LogFields {
  readonly route?: string;
  readonly status?: number;
  readonly reason?: string;
  readonly errorName?: string;
  /** A message catalogue file name such as de.json; never message text. */
  readonly catalogue?: string;
}

export type LogLevel = 'info' | 'warn' | 'error';

export type LogEvent =
  | 'auth.login.succeeded'
  | 'auth.login.rejected'
  | 'auth.login.rate_limited'
  | 'auth.logout'
  | 'auth.origin.rejected'
  | 'auth.library'
  | 'health.not_ready'
  | 'settings.inference.failed'
  | 'i18n.catalogue.skipped'
  | 'i18n.catalogue.fatal'
  | 'request.failed';

export function log(level: LogLevel, event: LogEvent, fields: LogFields = {}): void {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    event,
    ...(fields.route !== undefined ? { route: fields.route } : {}),
    ...(fields.status !== undefined ? { status: fields.status } : {}),
    ...(fields.reason !== undefined ? { reason: fields.reason } : {}),
    ...(fields.errorName !== undefined ? { errorName: fields.errorName } : {}),
    ...(fields.catalogue !== undefined ? { catalogue: fields.catalogue } : {}),
  });
  process.stdout.write(`${line}\n`);
}
