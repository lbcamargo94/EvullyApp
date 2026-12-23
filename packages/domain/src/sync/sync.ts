/**
 * Sync state of a local row (BACKEND.md §7.1): `pending` until the server
 * accepts it, then `synced` with the `server_version` it got.
 */
export type SyncState = 'pending' | 'synced';

/** Tables synced in V2.0 alpha.4: the profile, body and tracking. */
export const SYNC_TABLES_BODY = [
  'profiles',
  'projects',
  'profile_questionnaires',
  'tracking_configs',
  'profile_measurement_types',
  'tags',
  'body_weights',
  'body_weight_tags',
  'body_measurements',
  'body_measurement_values',
] as const;

/** Tables synced in V2.0 alpha.5: nutrition, training, cardio, habits and sleep. */
export const SYNC_TABLES_ROUTINE = [
  'food_logs',
  'meal_templates',
  'meal_template_items',
  'nutrition_targets',
  'water_logs',
  'exercises',
  'workout_plans',
  'workout_days',
  'workout_plan_exercises',
  'workout_sessions',
  'exercise_performances',
  'exercise_sets',
  'profile_exercise_settings',
  'cardio_sessions',
  'cardio_targets',
  'habit_definitions',
  'habit_logs',
  'sleep_logs',
  'sleep_targets',
] as const;

/**
 * Records sent in alpha.4, parents before children (a weight needs its tags).
 * `body_weight_tags` and `body_measurement_values` travel inside their weight
 * and measurement session: the desktop replaces them on every edit.
 */
export const SYNC_RECORD_TABLES_BODY = [
  'profiles',
  'projects',
  'profile_questionnaires',
  'tracking_configs',
  'profile_measurement_types',
  'tags',
  'body_weights',
  'body_measurements',
] as const;

/**
 * Records sent from alpha.5, parents before children (a set needs its
 * exercise performance, which needs its session). `meal_template_items`
 * travel inside their template; a food log and a template item carry their
 * food, created on the other computer when it is missing (BACKEND.md §7.3).
 * Only exercises created by the profile sync: the library has the same ids on
 * every computer.
 */
export const SYNC_RECORD_TABLES_ROUTINE = [
  'food_logs',
  'meal_templates',
  'nutrition_targets',
  'water_logs',
  'exercises',
  'workout_plans',
  'workout_days',
  'workout_plan_exercises',
  'workout_sessions',
  'exercise_performances',
  'exercise_sets',
  'profile_exercise_settings',
  'cardio_sessions',
  'cardio_targets',
  'habit_definitions',
  'habit_logs',
  'sleep_logs',
  'sleep_targets',
] as const;

/** Every synced record, in the order they are sent and written. */
export const SYNC_RECORD_TABLES = [
  ...SYNC_RECORD_TABLES_BODY,
  ...SYNC_RECORD_TABLES_ROUTINE,
] as const;
export type SyncRecordTableName = (typeof SYNC_RECORD_TABLES)[number];

/** Insert-only history (BACKEND.md §7.4): a new version is a new row, never a conflict. */
export const SYNC_HISTORY_TABLES: readonly SyncRecordTableName[] = [
  'profile_questionnaires',
  'tracking_configs',
  'nutrition_targets',
  'cardio_targets',
  'sleep_targets',
];

/**
 * Notice shown to the user about a synced record (BACKEND.md §7.4): `edit`
 * and `delete` come from the server's conflicts; `duplicate` is made on this
 * computer when two devices recorded the same night of sleep and only the
 * oldest record stays.
 */
export type SyncNoticeKind = 'edit' | 'delete' | 'duplicate';

/**
 * Two devices may each create the record that must be unique for a key (a
 * measurement type of the profile, the settings of an exercise, the night of
 * sleep). Every device keeps the one with the oldest id (UUID v7), so all
 * converge without asking.
 */
export function keepsOldestRecord(incomingId: string, localId: string): boolean {
  return incomingId < localId;
}

/** The state of a record on the server, before a change arrives. */
export interface StoredSyncVersion {
  serverVersion: number;
  deleted: boolean;
}

export interface IncomingSyncChange {
  /** The version the device edited from; null when it never received the record. */
  baseVersion: number | null;
  deleted: boolean;
}

export interface SyncDecision {
  /** Whether the server writes the change. */
  apply: boolean;
  /**
   * `edit`: it replaced an edit made on another device; `delete`: a deletion
   * beat an edit (either way). Recorded, never shown as an error.
   */
  conflict: 'edit' | 'delete' | null;
}

/**
 * Conflict policy of BACKEND.md §7.4: the last change received wins, except
 * that a deletion always wins over an edit. A change made from an older
 * version is a conflict; a record sent again after reconnecting (no base
 * version) is not.
 */
export function resolveSyncChange(
  current: StoredSyncVersion | null,
  incoming: IncomingSyncChange,
  history: boolean,
): SyncDecision {
  if (!current || history) return { apply: true, conflict: null };
  if (current.deleted) {
    return { apply: false, conflict: incoming.deleted ? null : 'delete' };
  }
  const stale = incoming.baseVersion !== null && incoming.baseVersion !== current.serverVersion;
  if (!stale) return { apply: true, conflict: null };
  return { apply: true, conflict: incoming.deleted ? 'delete' : 'edit' };
}

export const SYNC_TABLES = [...SYNC_TABLES_BODY, ...SYNC_TABLES_ROUTINE] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/**
 * Tables that stay on the computer in V2.0 (README §29.3): exams and the Coach
 * are sensitive; reminders, recommendations and settings belong to this
 * installation; measurement types are a fixed catalog. Foods are shared by
 * the computer's profiles, with no `profile_id`: they travel inside the food
 * logs and meal templates that use them (alpha.5), never as a catalog.
 */
export const LOCAL_ONLY_TABLES = [
  'settings',
  'measurement_types',
  'foods',
  'recommendation_events',
  'recommendation_decisions',
  'notification_preferences',
  'notification_events',
  'health_exams',
  'health_exam_results',
  'health_documents',
  'ai_usage_logs',
  'coach_conversations',
  'coach_messages',
  'coach_proposals',
  'coach_consult_questions',
] as const;

/** Minutes between automatic syncs while the app is open. */
export const SYNC_INTERVAL_MINUTES = 5;

/** Name of this installation in the account's device list; no computer or user name. */
export const DESKTOP_DEVICE_NAME = 'Evully para Windows';
