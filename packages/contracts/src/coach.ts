import { z } from 'zod';
import { muscleGroupSchema } from './workouts';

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
  'no_model',
]);

/** A model id as the provider names it, e.g. "gpt-…". */
export const coachModelSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._:-]{1,80}$/, 'Modelo inválido');

/** Per profile (README §21.5): the Coach starts off and is experimental. */
export const coachSettingsSchema = z.object({
  /**
   * The Coach exists in this build. It stays hidden until the test with a real
   * key (README §21.5); while false, `enabled` is false and nothing is called.
   */
  available: z.boolean(),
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

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD');
const count = z.number().int().nonnegative();
const amount = z.number().finite();
const optionalAmount = amount.nullable();
const label = z.string().trim().min(1).max(60);

/** Modules the person chooses to send (README §21.5). Health exams are never one of them. */
export const coachModuleSchema = z.enum([
  'body',
  'training',
  'nutrition',
  'sleep',
  'activity',
  'habits',
]);

export const coachWindowSchema = z.union([
  z.literal(7),
  z.literal(15),
  z.literal(30),
  z.literal(60),
]);

const pair = <T extends z.ZodType>(window: T) =>
  z.strictObject({ current: window, previous: window });

const againstTarget = z.strictObject({ average: optionalAmount, targetPercent: optionalAmount });

/**
 * What the Coach sends: figures already computed on the computer by the
 * Analytics Engine (README §20.1), with no names of people, notes or ids.
 * Strict objects: any field outside this shape (an exam, a note) is refused.
 */
export const coachContextSchema = z.strictObject({
  version: z.literal('coach.context@1'),
  today: localDate,
  days: coachWindowSchema,
  ranges: pair(z.strictObject({ from: localDate, to: localDate })),
  objective: z.enum(['fat_loss', 'muscle_gain', 'recomposition', 'maintenance']).nullable(),
  body: z
    .strictObject({
      weight: pair(
        z.strictObject({
          days: count,
          averageKg: optionalAmount,
          trendKg: optionalAmount,
          changeKg: optionalAmount,
          ratePerWeekKg: optionalAmount,
        }),
      ).nullable(),
      measurements: z
        .array(
          z.strictObject({
            name: label,
            ...pair(
              z.strictObject({ days: count, latestCm: optionalAmount, changeCm: optionalAmount }),
            ).shape,
          }),
        )
        .max(30),
    })
    .optional(),
  training: pair(
    z.strictObject({
      workouts: count,
      sets: count,
      volumeKg: amount,
      adherence: z.strictObject({ done: count, planned: count }).nullable(),
      groups: z
        .array(
          z.strictObject({
            muscleGroup: muscleGroupSchema,
            sets: count,
            volumeKg: amount,
            workouts: count,
          }),
        )
        .max(20),
      /** Every record of the window; `records` keeps the latest of each exercise. */
      recordCount: count,
      records: z
        .array(
          z.strictObject({
            date: localDate,
            exercise: label,
            kind: z.enum(['load', 'reps']),
            weightKg: amount,
            repetitions: count.nullable(),
            previous: amount,
          }),
        )
        .max(30),
    }),
  ).optional(),
  nutrition: pair(
    z.strictObject({
      days: count,
      calories: againstTarget,
      protein: againstTarget,
      carbohydrate: againstTarget,
      fat: againstTarget,
    }),
  ).optional(),
  sleep: pair(
    z.strictObject({
      nights: count,
      averageMinutes: optionalAmount,
      targetPercent: optionalAmount,
    }),
  ).optional(),
  activity: z
    .strictObject({
      cardio: pair(
        z.strictObject({
          sessions: count,
          minutes: amount,
          distanceKm: amount,
          minutesPerWeek: amount,
          targetPercent: optionalAmount,
        }),
      ),
      steps: pair(
        z.strictObject({ days: count, average: optionalAmount, daysAtTarget: count.nullable() }),
      ).nullable(),
    })
    .optional(),
  habits: z
    .array(
      z.strictObject({
        name: label,
        type: z.enum(['boolean', 'quantity', 'duration', 'time']),
        ...pair(z.strictObject({ done: count, days: count })).shape,
      }),
    )
    .max(30)
    .optional(),
});

export const sendCoachMessageInputSchema = z.object({
  profileId: z.uuid(),
  /** Null starts a new conversation. */
  conversationId: z.uuid().nullable(),
  message: z.string().trim().min(1, 'Escreva uma pergunta').max(2000, 'Use até 2.000 caracteres'),
  context: coachContextSchema,
});

/** A summary on request (README §21.5): the week is the last 7 days, the month the last 30. */
export const coachSummaryPeriodSchema = z.enum(['week', 'month']);

export const requestCoachSummaryInputSchema = z.object({
  profileId: z.uuid(),
  period: coachSummaryPeriodSchema,
  context: coachContextSchema,
});

export const coachConversationKindSchema = z.enum(['chat', 'summary']);

export const coachConversationInputSchema = z.object({
  profileId: z.uuid(),
  conversationId: z.uuid(),
});

export const coachMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  /** On the person's messages: exactly what went with it ("ver o que foi enviado"). */
  sent: z
    .object({
      promptVersion: z.string(),
      context: coachContextSchema,
      /** Earlier messages of the conversation sent with it, as text. */
      earlierMessages: count,
    })
    .nullable(),
  model: z.string().nullable(),
  inputTokens: count.nullable(),
  outputTokens: count.nullable(),
  createdAt: z.string(),
});

export const coachConversationSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  /** A summary starts with the summary request; questions can follow it. */
  kind: coachConversationKindSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const coachConversationSchema = coachConversationSummarySchema.extend({
  messages: z.array(coachMessageSchema),
});

/** A failed call keeps nothing but the usage row; the screen keeps the typed text. */
export const coachSendResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), conversation: coachConversationSchema }),
  z.object({ ok: z.literal(false), error: coachErrorSchema }),
]);

export type CoachModule = z.infer<typeof coachModuleSchema>;
export type CoachContext = z.infer<typeof coachContextSchema>;
export type SendCoachMessageInput = z.infer<typeof sendCoachMessageInputSchema>;
export type CoachSummaryPeriod = z.infer<typeof coachSummaryPeriodSchema>;
export type RequestCoachSummaryInput = z.infer<typeof requestCoachSummaryInputSchema>;
export type CoachConversationKind = z.infer<typeof coachConversationKindSchema>;
export type CoachConversationInput = z.infer<typeof coachConversationInputSchema>;
export type CoachMessage = z.infer<typeof coachMessageSchema>;
export type CoachConversationSummary = z.infer<typeof coachConversationSummarySchema>;
export type CoachConversation = z.infer<typeof coachConversationSchema>;
export type CoachSendResult = z.infer<typeof coachSendResultSchema>;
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
