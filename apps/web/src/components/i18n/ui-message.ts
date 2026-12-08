import { ProblemSchema, type ProblemCode } from '@ownhealth/contracts';
import type { Messages } from 'use-intl';

import type { Translator } from './create-formatters';

type LeafKeys<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : LeafKeys<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Any key of the source catalogue. */
export type MessageKey = LeafKeys<Messages>;

export type MessageValues = Readonly<Record<string, string | number>>;

/**
 * A message as data: state machines and loaders keep the key, and components
 * translate it at render time, in the language shown at that moment.
 */
export interface UiMessage {
  readonly key: MessageKey;
  readonly values?: MessageValues;
  /** The session ended; the UI offers to sign in again in a new tab. */
  readonly sessionExpired?: boolean;
}

export function uiMessage(
  key: MessageKey,
  values?: MessageValues,
  sessionExpired = false,
): UiMessage {
  return {
    key,
    ...(values ? { values } : {}),
    ...(sessionExpired ? { sessionExpired } : {}),
  };
}

export type ProblemKey = `errors.${ProblemCode}` | 'errors.unknown';

/**
 * The catalogue key of an API problem body. A problem with a code this client does not
 * know maps to `errors.unknown`; the server's English `message` is never shown. Returns
 * null when the body is not a problem at all, so the caller can name what failed.
 */
export function problemKey(body: unknown): ProblemKey | null {
  const parsed = ProblemSchema.safeParse(body);
  if (parsed.success) return `errors.${parsed.data.code}`;
  const code = typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : null;
  return typeof code === 'string' ? 'errors.unknown' : null;
}

/** Translates a message descriptor; keys and values are checked where descriptors are built. */
export function renderMessage(t: Translator, message: UiMessage): string {
  return (t as unknown as (key: string, values?: MessageValues) => string)(
    message.key,
    message.values,
  );
}
