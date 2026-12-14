import { z } from 'zod';

/** Error body of the HTTP API: ProblemDetails (RFC 9457) with a stable `code` (BACKEND.md §5). */
export const problemDetailsSchema = z.strictObject({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
});
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

/** `GET /health/live`: the process answers. */
export const healthLiveSchema = z.strictObject({ status: z.literal('ok') });
export type HealthLive = z.infer<typeof healthLiveSchema>;

const checkSchema = z.enum(['ok', 'unavailable']);

/** `GET /health/ready`: the API can serve requests (the database answers). */
export const healthReadySchema = z.strictObject({
  status: checkSchema,
  checks: z.strictObject({ database: checkSchema }),
});
export type HealthReady = z.infer<typeof healthReadySchema>;
