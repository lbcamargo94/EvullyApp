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

export const SYNC_TABLES = [...SYNC_TABLES_BODY, ...SYNC_TABLES_ROUTINE] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/**
 * Tables that stay on the computer in V2.0 (README §29.3): exams and the Coach
 * are sensitive; reminders, recommendations and settings belong to this
 * installation; measurement types are a fixed catalog. Foods are shared by
 * the computer's profiles, with no `profile_id`: whether they sync as a
 * household resource is decided in alpha.5 (a food log already carries a copy
 * of its food).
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

/** Name of this installation in the account's device list; no computer or user name. */
export const DESKTOP_DEVICE_NAME = 'Evully para Windows';
