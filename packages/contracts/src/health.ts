import * as z from 'zod';

export const HealthResponseSchema = z
  .strictObject({
    status: z.enum(['ok', 'unavailable']),
  })
  .meta({
    id: 'HealthResponse',
    description: 'Deliberately carries no version, dependency or error detail.',
  });

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
