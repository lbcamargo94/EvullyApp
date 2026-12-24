import { z } from 'zod';

// Sync protocol (BACKEND.md §7.3): records travel as camelCase copies of the
// desktop rows, without `server_version`, `sync_state` or the avatar file.
// A weight carries its tag ids, a measurement session its values and a meal
// template its items, because the desktop replaces those child rows on every
// edit. A food log and a template item carry their food: the catalog stays on
// each computer, and the other one creates a missing food with the same id.

const id = z.uuid();
const day = z.iso.date();
const instant = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().max(max);
/** numeric(5,2) on the server. */
const kg = z.number().min(0).max(999.99);
/** The project's weekly rate band: negative to lose weight; numeric(5,2) on the server. */
const kgPerWeek = z.number().min(-999.99).max(999.99);
/** numeric(4,1) on the server. */
const cm = z.number().min(0).max(999.9);
const order = z.number().int().min(0).max(1_000_000);
const flag = z.union([z.literal(0), z.literal(1)]);
/** Grams, kcal, millilitres: real numbers on the desktop, double precision on the server. */
const amount = z.number().min(0).max(1_000_000);
const count = (max: number) => z.number().int().min(0).max(max);

const created = { createdAt: instant };
const dates = { createdAt: instant, updatedAt: instant };
const deletable = { ...dates, deletedAt: instant.nullable() };

export const syncProfileRecordSchema = z.strictObject({
  id,
  name: text(200),
  birthDate: day.nullable(),
  sex: z.enum(['male', 'female']).nullable(),
  heightCm: cm.nullable(),
  unitSystem: z.literal('metric'),
  ...deletable,
});

export const syncProjectRecordSchema = z.strictObject({
  id,
  profileId: id,
  name: text(200),
  objective: z.enum(['fat_loss', 'muscle_gain', 'recomposition', 'maintenance']),
  startDate: day,
  targetDate: day,
  status: z.enum(['active', 'completed', 'archived']),
  notes: text(2000).nullable(),
  weeklyRateMinKg: kgPerWeek.nullable(),
  weeklyRateMaxKg: kgPerWeek.nullable(),
  ...deletable,
});

export const syncQuestionnaireRecordSchema = z.strictObject({
  id,
  profileId: id,
  questionnaireCode: text(100),
  questionnaireVersion: text(50),
  /** JSON text, as on the desktop. */
  answers: text(100_000),
  status: z.enum(['completed', 'skipped']),
  completedAt: instant,
  ...dates,
});

export const syncTrackingConfigRecordSchema = z.strictObject({
  id,
  profileId: id,
  effectiveFrom: day,
  weightDisplay: z.enum(['trend', 'daily', 'hidden']),
  /** JSON array text. */
  focusAreas: text(10_000),
  /** JSON array text. */
  enabledModules: text(10_000),
  source: z.enum(['questionnaire', 'manual', 'template', 'professional', 'recommendation']),
  ruleVersion: text(50).nullable(),
  questionnaireId: id.nullable(),
  ...dates,
});

export const syncProfileMeasurementTypeRecordSchema = z.strictObject({
  id,
  profileId: id,
  measurementTypeId: id,
  sortOrder: order,
  isActive: z.union([z.literal(0), z.literal(1)]),
  ...dates,
});

export const syncTagRecordSchema = z.strictObject({
  id,
  profileId: id,
  name: text(100),
  sortOrder: order,
  ...deletable,
});

export const syncWeightRecordSchema = z.strictObject({
  id,
  profileId: id,
  measuredOn: day,
  measuredAt: instant,
  weightKg: kg,
  notes: text(2000).nullable(),
  ...deletable,
  tagIds: z.array(id).max(100),
});

export const syncMeasurementValueRecordSchema = z.strictObject({
  id,
  measurementTypeId: id,
  valueCm: cm,
  ...dates,
});

export const syncMeasurementRecordSchema = z.strictObject({
  id,
  profileId: id,
  measuredOn: day,
  measuredAt: instant,
  notes: text(2000).nullable(),
  ...deletable,
  values: z.array(syncMeasurementValueRecordSchema).max(100),
});

/** A copy of the food a log or template item uses; never synced on its own. */
export const syncFoodRecordSchema = z.strictObject({
  id,
  name: text(200),
  brand: text(200).nullable(),
  referenceAmount: amount,
  referenceUnit: z.enum(['g', 'ml', 'portion']),
  caloriesKcal: amount,
  proteinG: amount,
  carbohydrateG: amount,
  fatG: amount,
  fiberG: amount.nullable(),
  sodiumMg: amount.nullable(),
  source: text(500).nullable(),
  referenceSource: z.literal('taco').nullable(),
  referenceCode: text(50).nullable(),
  /** JSON text, as on the desktop. */
  micronutrients: text(10_000).nullable(),
  ...deletable,
});

const nutrients = {
  caloriesKcal: amount,
  proteinG: amount,
  carbohydrateG: amount,
  fatG: amount,
  fiberG: amount.nullable(),
  sodiumMg: amount.nullable(),
};

export const syncFoodLogRecordSchema = z.strictObject({
  id,
  profileId: id,
  logDate: day,
  mealType: z.enum([
    'breakfast',
    'morning_snack',
    'lunch',
    'pre_workout',
    'dinner',
    'supper',
    'custom',
  ]),
  mealName: text(100).nullable(),
  foodId: id,
  /** JSON text: what the log keeps of the food (README §9.4). */
  foodSnapshot: text(20_000),
  quantity: amount,
  ...nutrients,
  consumedAt: instant.nullable(),
  sortOrder: order,
  ...deletable,
  food: syncFoodRecordSchema,
});

export const syncMealTemplateItemRecordSchema = z.strictObject({
  id,
  foodId: id,
  quantity: amount,
  sortOrder: order,
  ...created,
  food: syncFoodRecordSchema,
});

export const syncMealTemplateRecordSchema = z.strictObject({
  id,
  profileId: id,
  name: text(200),
  ...deletable,
  items: z.array(syncMealTemplateItemRecordSchema).max(200),
});

export const syncNutritionTargetRecordSchema = z.strictObject({
  id,
  profileId: id,
  effectiveFrom: day,
  caloriesKcal: amount,
  proteinG: amount,
  carbohydrateG: amount.nullable(),
  fatG: amount.nullable(),
  waterMl: amount.nullable(),
  reason: text(2000).nullable(),
  source: z.enum(['manual', 'recommendation', 'coach']),
  ...created,
});

export const syncWaterLogRecordSchema = z.strictObject({
  id,
  profileId: id,
  logDate: day,
  amountMl: amount,
  loggedAt: instant,
  ...deletable,
});

export const syncExerciseRecordSchema = z.strictObject({
  id,
  profileId: id,
  code: text(100).nullable(),
  name: text(200),
  muscleGroup: z.enum([
    'chest',
    'back',
    'shoulders',
    'biceps',
    'triceps',
    'forearms',
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'core',
    'lower_back',
    'cardio_other',
  ]),
  /** JSON array text. */
  secondaryMuscles: text(2000),
  equipment: text(200).nullable(),
  instructions: text(5000).nullable(),
  notes: text(2000).nullable(),
  loadIncrementKg: kg.nullable(),
  isActive: flag,
  ...dates,
});

export const syncWorkoutPlanRecordSchema = z.strictObject({
  id,
  profileId: id,
  name: text(200),
  status: z.enum(['active', 'archived']),
  ...deletable,
});

export const syncWorkoutDayRecordSchema = z.strictObject({
  id,
  profileId: id,
  planId: id,
  name: text(200),
  weekday: z.number().int().min(0).max(6).nullable(),
  sortOrder: order,
  ...deletable,
});

const seconds = count(86_400);
const reps = count(1000);

export const syncWorkoutPlanExerciseRecordSchema = z.strictObject({
  id,
  profileId: id,
  workoutDayId: id,
  exerciseId: id,
  sortOrder: order,
  sets: count(100),
  targetType: z.enum(['reps', 'seconds']),
  minReps: reps.nullable(),
  maxReps: reps.nullable(),
  minSeconds: seconds.nullable(),
  maxSeconds: seconds.nullable(),
  perSide: flag,
  minRir: count(10).nullable(),
  maxRir: count(10).nullable(),
  minRestSeconds: seconds.nullable(),
  maxRestSeconds: seconds.nullable(),
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncWorkoutSessionRecordSchema = z.strictObject({
  id,
  profileId: id,
  workoutDayId: id.nullable(),
  startedAt: instant,
  finishedAt: instant.nullable(),
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncExercisePerformanceRecordSchema = z.strictObject({
  id,
  profileId: id,
  sessionId: id,
  exerciseId: id,
  planExerciseId: id.nullable(),
  sortOrder: order,
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncExerciseSetRecordSchema = z.strictObject({
  id,
  profileId: id,
  performanceId: id,
  setNumber: count(1000),
  weightKg: kg.nullable(),
  repetitions: reps.nullable(),
  durationSeconds: seconds.nullable(),
  rir: count(10).nullable(),
  completed: flag,
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncProfileExerciseSettingRecordSchema = z.strictObject({
  id,
  profileId: id,
  exerciseId: id,
  loadIncrementKg: kg.nullable(),
  ...dates,
});

export const syncCardioSessionRecordSchema = z.strictObject({
  id,
  profileId: id,
  sessionDate: day,
  startedAt: instant,
  activityType: z.enum(['walking', 'cycling', 'running', 'elliptical', 'custom']),
  activityName: text(100).nullable(),
  durationMinutes: count(10_000),
  distanceKm: z.number().min(0).max(10_000).nullable(),
  steps: count(10_000_000).nullable(),
  intensity: z.enum(['light', 'moderate', 'vigorous']).nullable(),
  heartRateAverage: count(400).nullable(),
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncCardioTargetRecordSchema = z.strictObject({
  id,
  profileId: id,
  effectiveFrom: day,
  sessionsPerWeek: count(100).nullable(),
  minutesPerWeek: count(100_000).nullable(),
  ...created,
});

export const syncHabitDefinitionRecordSchema = z.strictObject({
  id,
  profileId: id,
  name: text(200),
  type: z.enum(['boolean', 'quantity', 'duration', 'time']),
  unit: text(50).nullable(),
  targetValue: amount.nullable(),
  sortOrder: order,
  isActive: flag,
  ...dates,
});

export const syncHabitLogRecordSchema = z.strictObject({
  id,
  profileId: id,
  habitDefinitionId: id,
  logDate: day,
  value: amount,
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncSleepLogRecordSchema = z.strictObject({
  id,
  profileId: id,
  sleepDate: day,
  bedTime: instant,
  sleepTime: instant.nullable(),
  wakeTime: instant,
  durationMinutes: count(10_000),
  quality: count(10).nullable(),
  notes: text(2000).nullable(),
  ...deletable,
});

export const syncSleepTargetRecordSchema = z.strictObject({
  id,
  profileId: id,
  effectiveFrom: day,
  minutesPerNight: count(10_000).nullable(),
  ...created,
});

/** One schema per synced record; the keys are the desktop table names. */
export const syncRecordSchemas = {
  profiles: syncProfileRecordSchema,
  projects: syncProjectRecordSchema,
  profile_questionnaires: syncQuestionnaireRecordSchema,
  tracking_configs: syncTrackingConfigRecordSchema,
  profile_measurement_types: syncProfileMeasurementTypeRecordSchema,
  tags: syncTagRecordSchema,
  body_weights: syncWeightRecordSchema,
  body_measurements: syncMeasurementRecordSchema,
  food_logs: syncFoodLogRecordSchema,
  meal_templates: syncMealTemplateRecordSchema,
  nutrition_targets: syncNutritionTargetRecordSchema,
  water_logs: syncWaterLogRecordSchema,
  exercises: syncExerciseRecordSchema,
  workout_plans: syncWorkoutPlanRecordSchema,
  workout_days: syncWorkoutDayRecordSchema,
  workout_plan_exercises: syncWorkoutPlanExerciseRecordSchema,
  workout_sessions: syncWorkoutSessionRecordSchema,
  exercise_performances: syncExercisePerformanceRecordSchema,
  exercise_sets: syncExerciseSetRecordSchema,
  profile_exercise_settings: syncProfileExerciseSettingRecordSchema,
  cardio_sessions: syncCardioSessionRecordSchema,
  cardio_targets: syncCardioTargetRecordSchema,
  habit_definitions: syncHabitDefinitionRecordSchema,
  habit_logs: syncHabitLogRecordSchema,
  sleep_logs: syncSleepLogRecordSchema,
  sleep_targets: syncSleepTargetRecordSchema,
} as const;
export type SyncFoodRecord = z.infer<typeof syncFoodRecordSchema>;

export type SyncRecordTable = keyof typeof syncRecordSchemas;
export type SyncRecords = { [K in SyncRecordTable]: z.infer<(typeof syncRecordSchemas)[K]> };
export type SyncRecord = SyncRecords[SyncRecordTable];

const version = z.number().int().positive();

function pushChange<K extends SyncRecordTable>(table: K) {
  return z.strictObject({
    table: z.literal(table),
    /** The server version this edit started from; null for a record the server never sent. */
    baseVersion: version.nullable(),
    data: syncRecordSchemas[table],
  });
}

function pulledChange<K extends SyncRecordTable>(table: K) {
  return z.strictObject({
    table: z.literal(table),
    serverVersion: version,
    data: syncRecordSchemas[table],
  });
}

export const syncPushChangeSchema = z.discriminatedUnion('table', [
  pushChange('profiles'),
  pushChange('projects'),
  pushChange('profile_questionnaires'),
  pushChange('tracking_configs'),
  pushChange('profile_measurement_types'),
  pushChange('tags'),
  pushChange('body_weights'),
  pushChange('body_measurements'),
  pushChange('food_logs'),
  pushChange('meal_templates'),
  pushChange('nutrition_targets'),
  pushChange('water_logs'),
  pushChange('exercises'),
  pushChange('workout_plans'),
  pushChange('workout_days'),
  pushChange('workout_plan_exercises'),
  pushChange('workout_sessions'),
  pushChange('exercise_performances'),
  pushChange('exercise_sets'),
  pushChange('profile_exercise_settings'),
  pushChange('cardio_sessions'),
  pushChange('cardio_targets'),
  pushChange('habit_definitions'),
  pushChange('habit_logs'),
  pushChange('sleep_logs'),
  pushChange('sleep_targets'),
]);
export type SyncPushChange = z.infer<typeof syncPushChangeSchema>;

export const syncPulledChangeSchema = z.discriminatedUnion('table', [
  pulledChange('profiles'),
  pulledChange('projects'),
  pulledChange('profile_questionnaires'),
  pulledChange('tracking_configs'),
  pulledChange('profile_measurement_types'),
  pulledChange('tags'),
  pulledChange('body_weights'),
  pulledChange('body_measurements'),
  pulledChange('food_logs'),
  pulledChange('meal_templates'),
  pulledChange('nutrition_targets'),
  pulledChange('water_logs'),
  pulledChange('exercises'),
  pulledChange('workout_plans'),
  pulledChange('workout_days'),
  pulledChange('workout_plan_exercises'),
  pulledChange('workout_sessions'),
  pulledChange('exercise_performances'),
  pulledChange('exercise_sets'),
  pulledChange('profile_exercise_settings'),
  pulledChange('cardio_sessions'),
  pulledChange('cardio_targets'),
  pulledChange('habit_definitions'),
  pulledChange('habit_logs'),
  pulledChange('sleep_logs'),
  pulledChange('sleep_targets'),
]);
export type SyncPulledChange = z.infer<typeof syncPulledChangeSchema>;

/** Most changes in one push or pull (BACKEND.md §7.3). */
export const SYNC_BATCH_LIMIT = 500;

/** `POST /v1/sync/push`, with an `Idempotency-Key` header. */
export const syncPushInputSchema = z.strictObject({
  profileId: id,
  deviceId: id,
  changes: z.array(syncPushChangeSchema).min(1).max(SYNC_BATCH_LIMIT),
});
export type SyncPushInput = z.infer<typeof syncPushInputSchema>;

export const syncIdempotencyKeySchema = z.string().trim().min(8).max(100);

export const syncPushResultSchema = z.strictObject({
  results: z.array(
    z.strictObject({
      table: z.enum(Object.keys(syncRecordSchemas) as [SyncRecordTable, ...SyncRecordTable[]]),
      id,
      serverVersion: version,
      /** `rejected`: the record was deleted on the server; `current` is its tombstone. */
      status: z.enum(['applied', 'rejected']),
      current: syncPulledChangeSchema.nullable(),
    }),
  ),
  /** Edits that replaced or lost to another device's edit (BACKEND.md §7.4). */
  conflicts: z.number().int().min(0),
});
export type SyncPushResult = z.infer<typeof syncPushResultSchema>;

/** `GET /v1/sync/pull?profileId=…&cursor=…&limit=…`. */
export const syncPullQuerySchema = z.strictObject({
  profileId: id,
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(SYNC_BATCH_LIMIT).default(SYNC_BATCH_LIMIT),
});
export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>;

/** A conflict the server recorded (BACKEND.md §7.4), sent to every device of the profile. */
export const syncNoticeSchema = z.strictObject({
  id,
  table: z.enum(Object.keys(syncRecordSchemas) as [SyncRecordTable, ...SyncRecordTable[]]),
  recordId: id,
  kind: z.enum(['edit', 'delete']),
  serverVersion: version,
  occurredAt: instant,
});
export type SyncNotice = z.infer<typeof syncNoticeSchema>;

export const syncPullResultSchema = z.strictObject({
  changes: z.array(syncPulledChangeSchema),
  /** Conflicts recorded after the cursor; they share its versions. */
  notices: z.array(syncNoticeSchema),
  /** The last version sent; the next pull starts after it. */
  nextCursor: z.number().int().min(0),
  hasMore: z.boolean(),
});
export type SyncPullResult = z.infer<typeof syncPullResultSchema>;
