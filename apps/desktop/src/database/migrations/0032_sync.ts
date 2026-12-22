import { sql, type Kysely } from 'kysely';

// Preparation for sync (README §29.3, BACKEND.md §7.1). Each synced table gets
// the server's version of the row (null until sent) and its local state; every
// existing row starts `pending`. `sync_connections` records which profile is
// connected to which account; the session token stays outside the database
// (SECURITY.md §4.3). The list is SYNC_TABLES of @evully/domain as of this
// migration, copied so a later change to it cannot alter a published migration.
const TABLES = [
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
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const table of TABLES) {
    await db.schema.alterTable(table).addColumn('server_version', 'integer').execute();
    await db.schema
      .alterTable(table)
      .addColumn('sync_state', 'text', (c) =>
        c
          .notNull()
          .defaultTo('pending')
          .check(sql`sync_state in ('pending', 'synced')`),
      )
      .execute();
  }

  await db.schema
    .createTable('sync_connections')
    .addColumn('profile_id', 'text', (c) =>
      c.primaryKey().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('account_id', 'text', (c) => c.notNull())
    .addColumn('account_name', 'text', (c) => c.notNull())
    .addColumn('account_email', 'text', (c) => c.notNull())
    .addColumn('household_id', 'text', (c) => c.notNull())
    .addColumn('device_id', 'text', (c) => c.notNull())
    .addColumn('connected_at', 'text', (c) => c.notNull())
    // Last server_version received (BACKEND.md §7.3); null before the first pull.
    .addColumn('pull_cursor', 'integer')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('sync_connections').execute();
  for (const table of TABLES) {
    await db.schema.alterTable(table).dropColumn('sync_state').execute();
    await db.schema.alterTable(table).dropColumn('server_version').execute();
  }
}
