import { ValidationError } from '@evully/domain';
import { z } from 'zod';

/** Parses request input with its contract; invalid input is a 422 ProblemDetails. */
export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ValidationError('request.invalid', 'Invalid request');
  return parsed.data;
}

export const idSchema = z.uuid();
