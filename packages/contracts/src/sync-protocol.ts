import { z } from 'zod';

// Sync protocol (BACKEND.md §7.3): records travel as camelCase copies of the
// desktop rows, without `server_version`, `sync_state` or the avatar file.
// A weight carries its tag ids and a measurement session its values, because
// the desktop replaces those child rows on every edit.

const id = z.uuid();
const day = z.iso.date();
const instant = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().max(max);
/** numeric(5,2) on the server. */
const kg = z.number().min(0).max(999.99);
/** numeric(4,1) on the server. */
const cm = z.number().min(0).max(999.9);
const order = z.number().int().min(0).max(1_000_000);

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
  weeklyRateMinKg: kg.nullable(),
  weeklyRateMaxKg: kg.nullable(),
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
} as const;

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

export const syncPullResultSchema = z.strictObject({
  changes: z.array(syncPulledChangeSchema),
  /** The last version sent; the next pull starts after it. */
  nextCursor: z.number().int().min(0),
  hasMore: z.boolean(),
});
export type SyncPullResult = z.infer<typeof syncPullResultSchema>;
