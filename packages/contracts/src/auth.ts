import * as z from 'zod';

/** Limits applied when an account password is set (administrative CLI). */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const EMAIL_MAX_LENGTH = 254;
export const USER_NAME_MAX_LENGTH = 200;

/** Maximum accepted size of a login request body in bytes. */
export const LOGIN_REQUEST_MAX_BYTES = 4096;

export const LoginRequestSchema = z
  .strictObject({
    email: z.email().max(EMAIL_MAX_LENGTH),
    // The minimum length is enforced when a password is set, not at login, so
    // that a login attempt never reveals the password policy of an account.
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .meta({ id: 'LoginRequest' });

export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const SessionUserSchema = z
  .strictObject({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
  })
  .meta({ id: 'SessionUser' });

export type SessionUser = z.infer<typeof SessionUserSchema>;

export const LoginResponseSchema = z
  .strictObject({
    user: SessionUserSchema,
  })
  .meta({
    id: 'LoginResponse',
    description:
      'The session identifier is delivered only as an HttpOnly cookie, never in the body.',
  });

export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const SessionResponseSchema = z
  .strictObject({
    user: SessionUserSchema,
    session: z.strictObject({
      expiresAt: z.iso.datetime(),
    }),
  })
  .meta({ id: 'SessionResponse' });

export type SessionResponse = z.infer<typeof SessionResponseSchema>;
