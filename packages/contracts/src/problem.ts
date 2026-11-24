import * as z from 'zod';

/**
 * Machine-readable error codes of the /api/v1 API. Messages are for humans
 * and may change; clients must branch on `code`.
 */
export const PROBLEM_CODES = [
  'invalid_request',
  'unsupported_media_type',
  'payload_too_large',
  'unauthenticated',
  'invalid_credentials',
  'forbidden_origin',
  'rate_limited',
  'internal_error',
  'service_unavailable',
] as const;

export type ProblemCode = (typeof PROBLEM_CODES)[number];

export const ProblemSchema = z
  .strictObject({
    code: z.enum(PROBLEM_CODES),
    message: z.string(),
  })
  .meta({
    id: 'Problem',
    description: 'Error response. Never contains credentials, session identifiers or health data.',
  });

export type Problem = z.infer<typeof ProblemSchema>;
