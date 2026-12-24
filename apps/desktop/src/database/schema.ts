import type { SyncState } from '@evully/domain';
import type { Generated } from 'kysely';

/** Kysely table types. Tables are added here together with their migration. */

export interface ProfilesTable {
  id: string;
  name: string;
  birth_date: string | null;
  sex: 'male' | 'female' | null;
  height_cm: number | null;
  avatar_path: string | null;
  unit_system: 'metric';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SettingsTable {
  id: string;
  profile_id: string | null;
  key: string;
  /** JSON text. */
  value: string;
  created_at: string;
  updated_at: string;
}

export interface MeasurementTypesTable {
  id: string;
  code: string;
  name: string;
  body_region: 'waist' | 'hips' | 'arms' | 'legs' | 'chest' | 'other';
  unit: 'cm';
  instructions: string;
  csv_name: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectsTable {
  id: string;
  profile_id: string;
  name: string;
  objective: 'fat_loss' | 'muscle_gain' | 'recomposition' | 'maintenance';
  start_date: string;
  target_date: string;
  status: 'active' | 'completed' | 'archived';
  notes: string | null;
  /** Added in 0020; null when the user set no band. */
  weekly_rate_min_kg: number | null;
  weekly_rate_max_kg: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProfileQuestionnairesTable {
  id: string;
  profile_id: string;
  questionnaire_code: string;
  questionnaire_version: string;
  /** JSON text. */
  answers: string;
  status: 'completed' | 'skipped';
  completed_at: string;
  created_at: string;
  updated_at: string;
}

export interface TrackingConfigsTable {
  id: string;
  profile_id: string;
  effective_from: string;
  weight_display: 'trend' | 'daily' | 'hidden';
  /** JSON array text. */
  focus_areas: string;
  /** JSON array text. */
  enabled_modules: string;
  source: 'questionnaire' | 'manual' | 'template' | 'professional' | 'recommendation';
  rule_version: string | null;
  questionnaire_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileMeasurementTypesTable {
  id: string;
  profile_id: string;
  measurement_type_id: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

/** Household catalog: no profile_id (README §6.1). */
export interface FoodsTable {
  id: string;
  name: string;
  brand: string | null;
  reference_amount: number;
  reference_unit: 'g' | 'ml' | 'portion';
  calories_kcal: number;
  protein_g: number;
  carbohydrate_g: number;
  fat_g: number;
  fiber_g: number | null;
  sodium_mg: number | null;
  source: string | null;
  reference_source: 'taco' | null;
  reference_code: string | null;
  /** JSON of `Micronutrients` (README §9.10). */
  micronutrients: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface FoodLogsTable {
  id: string;
  profile_id: string;
  log_date: string;
  meal_type:
    'breakfast' | 'morning_snack' | 'lunch' | 'pre_workout' | 'dinner' | 'supper' | 'custom';
  meal_name: string | null;
  food_id: string;
  /** JSON of the domain FoodSnapshot. */
  food_snapshot: string;
  quantity: number;
  calories_kcal: number;
  protein_g: number;
  carbohydrate_g: number;
  fat_g: number;
  fiber_g: number | null;
  sodium_mg: number | null;
  consumed_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MealTemplatesTable {
  id: string;
  profile_id: string;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MealTemplateItemsTable {
  id: string;
  meal_template_id: string;
  food_id: string;
  quantity: number;
  sort_order: number;
  created_at: string;
}

/** History only: rows are never updated nor deleted (README §6.1). */
export interface NutritionTargetsTable {
  id: string;
  profile_id: string;
  effective_from: string;
  calories_kcal: number;
  protein_g: number;
  carbohydrate_g: number | null;
  fat_g: number | null;
  water_ml: number | null;
  reason: string | null;
  source: 'manual' | 'recommendation' | 'coach';
  created_at: string;
}

export interface WaterLogsTable {
  id: string;
  profile_id: string;
  log_date: string;
  amount_ml: number;
  logged_at: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** System exercises have profile_id null and a code; profile exercises have no code. */
export interface ExercisesTable {
  id: string;
  profile_id: string | null;
  code: string | null;
  name: string;
  muscle_group:
    | 'chest'
    | 'back'
    | 'shoulders'
    | 'biceps'
    | 'triceps'
    | 'forearms'
    | 'quadriceps'
    | 'hamstrings'
    | 'glutes'
    | 'calves'
    | 'core'
    | 'lower_back'
    | 'cardio_other';
  /** JSON array of muscle groups. */
  secondary_muscles: string;
  equipment: string | null;
  instructions: string | null;
  notes: string | null;
  load_increment_kg: number | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface WorkoutPlansTable {
  id: string;
  profile_id: string;
  name: string;
  status: 'active' | 'archived';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface WorkoutDaysTable {
  id: string;
  profile_id: string;
  plan_id: string;
  name: string;
  /** 1 = Monday … 7 = Sunday. */
  weekday: number | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface WorkoutPlanExercisesTable {
  id: string;
  profile_id: string;
  workout_day_id: string;
  exercise_id: string;
  sort_order: number;
  sets: number;
  target_type: 'reps' | 'seconds';
  min_reps: number | null;
  max_reps: number | null;
  min_seconds: number | null;
  max_seconds: number | null;
  per_side: number;
  min_rir: number | null;
  max_rir: number | null;
  min_rest_seconds: number | null;
  max_rest_seconds: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface WorkoutSessionsTable {
  id: string;
  profile_id: string;
  workout_day_id: string | null;
  started_at: string;
  finished_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ExercisePerformancesTable {
  id: string;
  profile_id: string;
  session_id: string;
  exercise_id: string;
  plan_exercise_id: string | null;
  sort_order: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ExerciseSetsTable {
  id: string;
  profile_id: string;
  performance_id: string;
  set_number: number;
  weight_kg: number | null;
  repetitions: number | null;
  duration_seconds: number | null;
  rir: number | null;
  completed: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProfileExerciseSettingsTable {
  id: string;
  profile_id: string;
  exercise_id: string;
  load_increment_kg: number | null;
  created_at: string;
  updated_at: string;
}

export interface CardioSessionsTable {
  id: string;
  profile_id: string;
  session_date: string;
  started_at: string;
  activity_type: 'walking' | 'cycling' | 'running' | 'elliptical' | 'custom';
  activity_name: string | null;
  duration_minutes: number;
  distance_km: number | null;
  steps: number | null;
  intensity: 'light' | 'moderate' | 'vigorous' | null;
  heart_rate_average: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CardioTargetsTable {
  id: string;
  profile_id: string;
  effective_from: string;
  sessions_per_week: number | null;
  minutes_per_week: number | null;
  created_at: string;
}

export interface SleepLogsTable {
  id: string;
  profile_id: string;
  sleep_date: string;
  bed_time: string;
  sleep_time: string | null;
  wake_time: string;
  duration_minutes: number;
  quality: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SleepTargetsTable {
  id: string;
  profile_id: string;
  effective_from: string;
  minutes_per_night: number | null;
  created_at: string;
}

export interface RecommendationEventsTable {
  id: string;
  profile_id: string;
  rule_id: string;
  rule_version: number;
  subject_key: string;
  level: 'info' | 'attention';
  /** JSON text, validated by the rule's schema (packages/contracts). */
  evidence: string;
  detected_on: string;
  status: 'open' | 'snoozed' | 'dismissed' | 'accepted' | 'resolved';
  status_on: string;
  snoozed_until: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface RecommendationDecisionsTable {
  id: string;
  profile_id: string;
  event_id: string;
  decision: 'dismissed' | 'snoozed' | 'accepted';
  decided_at: string;
  created_at: string;
}

export interface NotificationPreferencesTable {
  id: string;
  profile_id: string;
  channel: string;
  event_type: string;
  enabled: number;
  preferred_time: string;
  weekday: number | null;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  timezone: string | null;
  created_at: string;
}

export interface NotificationEventsTable {
  id: string;
  profile_id: string;
  channel: string;
  event_type: string;
  local_date: string;
  shown_at: string;
  created_at: string;
}

/** Evully Health (README §24): exams typed by hand. */
export interface HealthExamsTable {
  id: string;
  profile_id: string;
  collected_on: string;
  laboratory: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** The laboratory's own range per result (README §24.2); the flag is derived on read. */
export interface HealthExamResultsTable {
  id: string;
  profile_id: string;
  exam_id: string;
  sort_order: number;
  analyte_code: string | null;
  analyte_name: string;
  value: number;
  unit: string;
  reference_min: number | null;
  reference_max: number | null;
  reference_text: string | null;
  created_at: string;
  deleted_at: string | null;
}

/** The laboratory PDF of an exam, stored as it is (README §24.2). */
export interface HealthDocumentsTable {
  id: string;
  profile_id: string;
  exam_id: string;
  file_name: string;
  size_bytes: number;
  sha256: string;
  content: Uint8Array;
  created_at: string;
  deleted_at: string | null;
}

/** One call to the AI provider, without its content (README §21.4). */
export interface AiUsageLogsTable {
  id: string;
  profile_id: string;
  provider: 'openai';
  model: string | null;
  purpose: 'connection_test' | 'chat' | 'summary' | 'proposal';
  prompt_version: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** 1 when the call succeeded. */
  ok: number;
  error: string | null;
  created_at: string;
  deleted_at: string | null;
}

/** A Coach proposal and its decision (README §21.5); JSON columns are checked by zod. */
export interface CoachProposalsTable {
  id: string;
  profile_id: string;
  conversation_id: string;
  message_id: string;
  kind: 'nutrition_target' | 'workout_plan';
  prompt_version: string;
  /** The record the proposal starts from: the nutrition target or the workout plan. */
  base_target_id: string;
  base_json: string;
  options_json: string;
  proposed_json: string;
  status: 'open' | 'accepted' | 'edited' | 'rejected';
  applied_json: string | null;
  target_id: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface CoachConversationsTable {
  id: string;
  profile_id: string;
  /** The first question, shortened, or the summary's name and days. */
  title: string;
  kind: 'chat' | 'summary' | 'proposal' | 'checkin' | 'question';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** Questions for the consultation (README §21.6). */
export interface CoachConsultQuestionsTable {
  id: string;
  profile_id: string;
  text: string;
  created_at: string;
  deleted_at: string | null;
}

export interface CoachMessagesTable {
  id: string;
  profile_id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  /** On the person's messages: what went with it (README §21.5). */
  prompt_version: string | null;
  context_json: string | null;
  earlier_messages: number | null;
  /** On the answers: the model and the tokens it reported. */
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: string;
  deleted_at: string | null;
}

export interface HabitDefinitionsTable {
  id: string;
  profile_id: string;
  name: string;
  type: 'boolean' | 'quantity' | 'duration' | 'time';
  unit: string | null;
  target_value: number | null;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface HabitLogsTable {
  id: string;
  profile_id: string;
  habit_definition_id: string;
  log_date: string;
  value: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TagsTable {
  id: string;
  profile_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface BodyWeightsTable {
  id: string;
  profile_id: string;
  measured_on: string;
  measured_at: string;
  weight_kg: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface BodyWeightTagsTable {
  body_weight_id: string;
  tag_id: string;
  created_at: string;
}

export interface BodyMeasurementsTable {
  id: string;
  profile_id: string;
  measured_on: string;
  measured_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface BodyMeasurementValuesTable {
  id: string;
  measurement_id: string;
  measurement_type_id: string;
  value_cm: number;
  created_at: string;
  updated_at: string;
}

/** Sync bookkeeping on the tables that sync (migration 0032, BACKEND.md §7.1). */
export interface SyncColumns {
  /** The server's version of the row; null until it is sent. */
  server_version: Generated<number | null>;
  sync_state: Generated<SyncState>;
}

type Synced<T> = T & SyncColumns;

/** A local profile connected to an account (README §29.3); the token is not here. */
export interface SyncConnectionsTable {
  profile_id: string;
  account_id: string;
  account_name: string;
  account_email: string;
  household_id: string;
  device_id: string;
  connected_at: string;
  pull_cursor: number | null;
  /** Added in 0033. ISO 8601 UTC of the last sync that finished. */
  last_synced_at: string | null;
  /** Added in 0033. Code of the last failed sync. */
  sync_error: string | null;
}

/** What sync tells the user about a record (migration 0034, BACKEND.md §7.4). */
export interface SyncNoticesTable {
  id: string;
  profile_id: string;
  table_name: string;
  record_id: string;
  kind: 'edit' | 'delete' | 'duplicate';
  /** Local date of the record (`YYYY-MM-DD`), when it has one. */
  record_date: string | null;
  occurred_at: string;
  dismissed_at: string | null;
}

export interface DatabaseSchema {
  profiles: Synced<ProfilesTable>;
  settings: SettingsTable;
  measurement_types: MeasurementTypesTable;
  projects: Synced<ProjectsTable>;
  profile_questionnaires: Synced<ProfileQuestionnairesTable>;
  tracking_configs: Synced<TrackingConfigsTable>;
  profile_measurement_types: Synced<ProfileMeasurementTypesTable>;
  tags: Synced<TagsTable>;
  body_weights: Synced<BodyWeightsTable>;
  body_weight_tags: Synced<BodyWeightTagsTable>;
  body_measurements: Synced<BodyMeasurementsTable>;
  body_measurement_values: Synced<BodyMeasurementValuesTable>;
  foods: FoodsTable;
  food_logs: Synced<FoodLogsTable>;
  meal_templates: Synced<MealTemplatesTable>;
  meal_template_items: Synced<MealTemplateItemsTable>;
  nutrition_targets: Synced<NutritionTargetsTable>;
  water_logs: Synced<WaterLogsTable>;
  exercises: Synced<ExercisesTable>;
  workout_plans: Synced<WorkoutPlansTable>;
  workout_days: Synced<WorkoutDaysTable>;
  workout_plan_exercises: Synced<WorkoutPlanExercisesTable>;
  workout_sessions: Synced<WorkoutSessionsTable>;
  exercise_performances: Synced<ExercisePerformancesTable>;
  exercise_sets: Synced<ExerciseSetsTable>;
  profile_exercise_settings: Synced<ProfileExerciseSettingsTable>;
  cardio_sessions: Synced<CardioSessionsTable>;
  cardio_targets: Synced<CardioTargetsTable>;
  habit_definitions: Synced<HabitDefinitionsTable>;
  habit_logs: Synced<HabitLogsTable>;
  sleep_logs: Synced<SleepLogsTable>;
  sleep_targets: Synced<SleepTargetsTable>;
  recommendation_events: RecommendationEventsTable;
  recommendation_decisions: RecommendationDecisionsTable;
  notification_preferences: NotificationPreferencesTable;
  notification_events: NotificationEventsTable;
  health_exams: HealthExamsTable;
  health_exam_results: HealthExamResultsTable;
  health_documents: HealthDocumentsTable;
  ai_usage_logs: AiUsageLogsTable;
  coach_conversations: CoachConversationsTable;
  coach_messages: CoachMessagesTable;
  coach_proposals: CoachProposalsTable;
  coach_consult_questions: CoachConsultQuestionsTable;
  sync_connections: SyncConnectionsTable;
  sync_notices: SyncNoticesTable;
}
