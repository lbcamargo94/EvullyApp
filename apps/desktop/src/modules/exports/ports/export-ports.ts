import type {
  DatabaseSchema,
  ExercisesTable,
  HealthDocumentsTable,
  ProfilesTable,
  SyncColumns,
} from '../../../database/schema';

/** Tables with a `profile_id` column, exported as rows of the profile (README §14.3). */
export const PROFILE_EXPORT_TABLES = [
  'settings',
  'projects',
  'profile_questionnaires',
  'tracking_configs',
  'profile_measurement_types',
  'tags',
  'body_weights',
  'body_measurements',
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
  'sleep_logs',
  'sleep_targets',
  'habit_definitions',
  'habit_logs',
  'recommendation_events',
  'recommendation_decisions',
  'notification_preferences',
  'notification_events',
  'health_exams',
  'health_exam_results',
  'health_documents',
  'ai_usage_logs',
  // Carried by the transfer; the data export leaves them out (README §21.5).
  'coach_conversations',
  'coach_messages',
  'coach_proposals',
  'coach_consult_questions',
] as const satisfies readonly (keyof DatabaseSchema)[];

/** Child tables without `profile_id`, read through their parent row. */
export const CHILD_EXPORT_TABLES = [
  'body_weight_tags',
  'body_measurement_values',
  'meal_template_items',
] as const satisfies readonly (keyof DatabaseSchema)[];

/** Child table → its parent table and the column that points to it. */
export const CHILD_PARENT = {
  body_weight_tags: { parent: 'body_weights', column: 'body_weight_id' },
  body_measurement_values: { parent: 'body_measurements', column: 'measurement_id' },
  meal_template_items: { parent: 'meal_templates', column: 'meal_template_id' },
} as const satisfies Record<(typeof CHILD_EXPORT_TABLES)[number], unknown>;

/** Shared catalogs: only the rows the profile references are exported. */
export const SHARED_EXPORT_TABLES = [
  'foods',
  'measurement_types',
] as const satisfies readonly (keyof DatabaseSchema)[];

/**
 * Tables that belong to this computer and are never exported or transferred:
 * the link of a profile to an account and the sync notices (README §29.3).
 */
export const LOCAL_EXPORT_EXCLUDED_TABLES = [
  'sync_connections',
  'sync_notices',
] as const satisfies readonly (keyof DatabaseSchema)[];

export type ExportTable =
  | (typeof PROFILE_EXPORT_TABLES)[number]
  | (typeof CHILD_EXPORT_TABLES)[number]
  | (typeof SHARED_EXPORT_TABLES)[number];

/**
 * A row as exported: BLOB columns (the exam PDFs) travel as base64 text
 * (README §14.4); the sync columns stay on this computer (BACKEND.md §7.1).
 */
export type ExportRow<K extends ExportTable> = K extends 'health_documents'
  ? Omit<HealthDocumentsTable, 'content'> & { content: string }
  : Omit<DatabaseSchema[K], keyof SyncColumns>;

export type ExportTables = { [K in ExportTable]: ExportRow<K>[] };

export type ProfileTables = {
  [
    K in (typeof PROFILE_EXPORT_TABLES)[number] | (typeof CHILD_EXPORT_TABLES)[number]
  ]: ExportRow<K>[];
};

export interface SharedIds {
  foodIds: string[];
  measurementTypeIds: string[];
  /** System exercises (no profile) used by the profile's plans and workouts. */
  exerciseIds: string[];
}

/** Reads one profile's rows; every query filters by `profile_id` or by a parent that does. */
export interface ExportRepository {
  /** The profile (not deleted) or null. */
  profile(profileId: string): Promise<ProfilesTable | null>;
  /** Every row of the profile, soft-deleted ones included; the use case picks what to export. */
  profileRows(profileId: string): Promise<ProfileTables>;
  /** Rows of the shared catalogs by id, plus the system exercises. */
  sharedRows(ids: SharedIds): Promise<{
    foods: DatabaseSchema['foods'][];
    measurement_types: DatabaseSchema['measurement_types'][];
    exercises: ExercisesTable[];
  }>;
}

/** Save dialogs and file writing in the main process; the renderer never sends paths. */
export interface ExportFiles {
  /** Asks where to save and writes the text. Returns the chosen file name, or null if cancelled. */
  saveJson(defaultFileName: string, content: string): Promise<string | null>;
  /** Asks where to save and writes a zip with these files. Null if cancelled. */
  saveZip(defaultFileName: string, files: Record<string, string>): Promise<string | null>;
}
