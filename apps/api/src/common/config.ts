import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\/\S+$/),
});

export type ApiConfig = z.infer<typeof configSchema>;

/** Raised at startup when the environment is invalid; names the variables, never their values. */
export class ConfigError extends Error {
  constructor(readonly variables: string[]) {
    super(`Invalid API configuration: ${variables.join(', ')}`);
    this.name = 'ConfigError';
  }
}

/** Validates the environment once at startup (BACKEND.md §12). */
export function loadConfig(env: Record<string, string | undefined>): ApiConfig {
  const parsed = configSchema.safeParse(env);
  if (parsed.success) return parsed.data;
  const variables = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
  throw new ConfigError(variables.sort());
}
