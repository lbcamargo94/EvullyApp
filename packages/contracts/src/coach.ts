import { z } from 'zod';

/** Providers the Coach can call (README §21.5); only OpenAI in V1.6. */
export const coachProviderSchema = z.enum(['openai']);

/** Why the provider was called; recorded in the usage log (README §21.4). */
export const coachPurposeSchema = z.enum(['connection_test', 'chat', 'summary', 'proposal']);

/** Stable reasons a call failed; the screen turns them into pt-BR text. */
export const coachErrorSchema = z.enum([
  'invalid_key',
  'no_access',
  'rate_limited',
  'network',
  'provider_error',
  'no_key',
]);

/** A model id as the provider names it, e.g. "gpt-…". */
export const coachModelSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._:-]{1,80}$/, 'Modelo inválido');

/** Per profile (README §21.5): the Coach starts off and is experimental. */
export const coachSettingsSchema = z.object({
  enabled: z.boolean(),
  /** When the profile accepted the notice about sending data to the provider. */
  consentAcceptedAt: z.string().nullable(),
  provider: coachProviderSchema,
  model: coachModelSchema.nullable(),
  /** A key is saved for this profile on this computer; the key itself never leaves main. */
  hasKey: z.boolean(),
  /** Whether Windows can protect the key (Electron `safeStorage`). */
  encryptionAvailable: z.boolean(),
});

export const setCoachEnabledInputSchema = z.object({
  profileId: z.uuid(),
  enabled: z.boolean(),
});

export const saveCoachKeyInputSchema = z.object({
  profileId: z.uuid(),
  apiKey: z
    .string()
    .trim()
    .min(20, 'A chave parece curta demais')
    .max(300, 'A chave parece longa demais')
    .regex(/^\S+$/, 'A chave não tem espaços'),
});

export const setCoachModelInputSchema = z.object({
  profileId: z.uuid(),
  model: coachModelSchema,
});

/** Result of "Testar conexão": a request that uses no tokens. */
export const coachConnectionSchema = z.object({
  ok: z.boolean(),
  error: coachErrorSchema.nullable(),
  /** Chat models the key can use, sorted; empty when the test failed. */
  models: z.array(coachModelSchema),
  checkedAt: z.string(),
});

/** One call to the provider, without its content (README §21.4). */
export const coachUsageEntrySchema = z.object({
  id: z.string(),
  provider: coachProviderSchema,
  model: z.string().nullable(),
  purpose: coachPurposeSchema,
  promptVersion: z.string().nullable(),
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  ok: z.boolean(),
  error: coachErrorSchema.nullable(),
  createdAt: z.string(),
});

/** The recent calls and the totals of the last 30 days. */
export const coachUsageSchema = z.object({
  entries: z.array(coachUsageEntrySchema),
  last30Days: z.object({
    calls: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
  }),
});

export type CoachUsage = z.infer<typeof coachUsageSchema>;
export type CoachProvider = z.infer<typeof coachProviderSchema>;
export type CoachPurpose = z.infer<typeof coachPurposeSchema>;
export type CoachError = z.infer<typeof coachErrorSchema>;
export type CoachSettings = z.infer<typeof coachSettingsSchema>;
export type SetCoachEnabledInput = z.infer<typeof setCoachEnabledInputSchema>;
export type SaveCoachKeyInput = z.infer<typeof saveCoachKeyInputSchema>;
export type SetCoachModelInput = z.infer<typeof setCoachModelInputSchema>;
export type CoachConnection = z.infer<typeof coachConnectionSchema>;
export type CoachUsageEntry = z.infer<typeof coachUsageEntrySchema>;
