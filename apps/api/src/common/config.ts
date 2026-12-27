import { z } from 'zod';

const list = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  /** Public base URL of the API, used in auth callbacks. */
  API_PUBLIC_URL: z.url({ protocol: /^https?$/ }),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\/\S+$/),
  /** Signs sessions and tokens; at least 32 characters, never committed. */
  AUTH_SECRET: z.string().min(32),
  SMTP_URL: z.string().regex(/^smtps?:\/\/\S+$/),
  MAIL_FROM: z.string().min(3),
  /** Comma-separated e-mails allowed to create an account (README §29.3). */
  SIGNUP_ALLOWLIST: list,
  /**
   * Addresses of the reverse proxy whose `X-Forwarded-For` is trusted for the
   * client IP (comma-separated IPs or CIDRs); empty when clients connect directly.
   */
  TRUST_PROXY: list,
  /** Runs the background jobs (pg-boss, BACKEND.md §10) in this process; tests turn them off. */
  JOBS_ENABLED: z.stringbool().default(true),
  /** OAuth client id of the desktop app on Google Cloud; without it, Google sign-in is off. */
  GOOGLE_CLIENT_ID: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .regex(/^[\w.-]+\.apps\.googleusercontent\.com$/)
      .optional(),
  ),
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
