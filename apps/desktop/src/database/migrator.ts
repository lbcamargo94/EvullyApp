import type { Kysely } from 'kysely';
import { Migrator, type Migration, type MigrationProvider } from 'kysely/migration';
import * as m0001 from './migrations/0001_initial';
import * as m0002 from './migrations/0002_profiles_settings';
import * as m0003 from './migrations/0003_tracking';
import * as m0004 from './migrations/0004_body_weights';
import * as m0005 from './migrations/0005_body_measurements';
import * as m0006 from './migrations/0006_foods';
import * as m0007 from './migrations/0007_food_logs';
import * as m0008 from './migrations/0008_meal_templates';
import * as m0009 from './migrations/0009_nutrition_targets_water';
import * as m0010 from './migrations/0010_exercises';
import * as m0011 from './migrations/0011_workout_plans';
import * as m0012 from './migrations/0012_workout_sessions';
import * as m0013 from './migrations/0013_profile_exercise_settings';
import * as m0014 from './migrations/0014_cardio_sessions';
import * as m0015 from './migrations/0015_habits';
import * as m0016 from './migrations/0016_cardio_targets';
import * as m0017 from './migrations/0017_sleep_logs';
import * as m0018 from './migrations/0018_sleep_targets';
import * as m0019 from './migrations/0019_recommendations';
import * as m0020 from './migrations/0020_project_rate_band';
import * as m0021 from './migrations/0021_tracking_source_recommendation';
import * as m0022 from './migrations/0022_reminders';
import * as m0023 from './migrations/0023_health';
import * as m0024 from './migrations/0024_health_documents';
import * as m0025 from './migrations/0025_coach_usage';
import * as m0026 from './migrations/0026_coach_conversations';
import * as m0027 from './migrations/0027_coach_conversation_kind';
import * as m0028 from './migrations/0028_coach_proposals';
import * as m0029 from './migrations/0029_coach_consult_questions';
import * as m0030 from './migrations/0030_food_reference';
import * as m0031 from './migrations/0031_food_micronutrients';
import * as m0032 from './migrations/0032_sync';
import * as m0033 from './migrations/0033_sync_tracking';
import * as m0034 from './migrations/0034_sync_routine';

// Migrations are imported statically so they are bundled into the app.
// Never edit a published migration; add a new one (README §6.4).
const migrations: Record<string, Migration> = {
  '0001_initial': m0001,
  '0002_profiles_settings': m0002,
  '0003_tracking': m0003,
  '0004_body_weights': m0004,
  '0005_body_measurements': m0005,
  '0006_foods': m0006,
  '0007_food_logs': m0007,
  '0008_meal_templates': m0008,
  '0009_nutrition_targets_water': m0009,
  '0010_exercises': m0010,
  '0011_workout_plans': m0011,
  '0012_workout_sessions': m0012,
  '0013_profile_exercise_settings': m0013,
  '0014_cardio_sessions': m0014,
  '0015_habits': m0015,
  '0016_cardio_targets': m0016,
  '0017_sleep_logs': m0017,
  '0018_sleep_targets': m0018,
  '0019_recommendations': m0019,
  '0020_project_rate_band': m0020,
  '0021_tracking_source_recommendation': m0021,
  '0022_reminders': m0022,
  '0023_health': m0023,
  '0024_health_documents': m0024,
  '0025_coach_usage': m0025,
  '0026_coach_conversations': m0026,
  '0027_coach_conversation_kind': m0027,
  '0028_coach_proposals': m0028,
  '0029_coach_consult_questions': m0029,
  '0030_food_reference': m0030,
  '0031_food_micronutrients': m0031,
  '0032_sync': m0032,
  '0033_sync_tracking': m0033,
  '0034_sync_routine': m0034,
};

/** Latest migration of this app: a backup with a newer one cannot be restored (README §14.2). */
export const LATEST_MIGRATION = Object.keys(migrations).sort().at(-1) ?? '';

const provider: MigrationProvider = { getMigrations: async () => migrations };

/** Applies pending migrations; throws if any fails. */
export async function migrateToLatest<DB>(db: Kysely<DB>): Promise<string[]> {
  const { error, results } = await new Migrator({ db, provider }).migrateToLatest();
  if (error) throw error;
  return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}

/** True when the database has migrations that were not applied yet. */
export async function hasPendingMigrations<DB>(db: Kysely<DB>): Promise<boolean> {
  const all = await new Migrator({ db, provider }).getMigrations();
  return all.some((m) => m.executedAt === undefined);
}
