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
  'not_found',
  'tracker_not_initialized',
  'version_conflict',
  'entry_id_conflict',
  'mutation_id_conflict',
  'tracker_id_conflict',
  'unusual_value_confirmation_required',
  'ambiguous_local_time',
  'nonexistent_local_time',
  'invalid_time_zone',
  'unsupported_locale',
  'date_range_too_large',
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
