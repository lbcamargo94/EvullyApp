import { sql, type Kysely } from 'kysely';

// Sync of nutrition, training, cardio, habits and sleep (V2.0 alpha.5,
// BACKEND.md §7.3), with the triggers of migration 0033 on the new record
// tables. A meal template's items travel with it, so changing them marks the
// template. `sync_notices` keeps what sync tells the user (BACKEND.md §7.4):
// the server's conflicts and the duplicates solved here. Table list as of this
// migration (SYNC_RECORD_TABLES_ROUTINE of @evully/domain).
const RECORD_TABLES = [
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
];

const EVENTS = ['insert', 'update', 'delete'] as const;

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const table of RECORD_TABLES) {
    await sql
      .raw(
        `create trigger ${table}_sync_pending after update on ${table}
         when old.sync_state = 'synced' and new.sync_state = 'synced'
           and new.server_version is old.server_version
         begin
           update ${table} set sync_state = 'pending' where id = new.id;
         end`,
      )
      .execute(db);
  }
  for (const event of EVENTS) {
    const row = event === 'delete' ? 'old' : 'new';
    await sql
      .raw(
        `create trigger meal_template_items_sync_${event} after ${event} on meal_template_items
         begin
           update meal_templates set sync_state = 'pending'
           where id = ${row}.meal_template_id and sync_state = 'synced';
         end`,
      )
      .execute(db);
  }

  await db.schema
    .createTable('sync_notices')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('profile_id', 'text', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('table_name', 'text', (c) => c.notNull())
    .addColumn('record_id', 'text', (c) => c.notNull())
    .addColumn('kind', 'text', (c) =>
      c.notNull().check(sql`kind in ('edit', 'delete', 'duplicate')`),
    )
    .addColumn('record_date', 'text')
    .addColumn('occurred_at', 'text', (c) => c.notNull())
    .addColumn('dismissed_at', 'text')
    .execute();
  await db.schema
    .createIndex('sync_notices_profile')
    .on('sync_notices')
    .columns(['profile_id', 'dismissed_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('sync_notices').execute();
  for (const event of EVENTS) {
    await sql.raw(`drop trigger meal_template_items_sync_${event}`).execute(db);
  }
  for (const table of RECORD_TABLES) {
    await sql.raw(`drop trigger ${table}_sync_pending`).execute(db);
  }
}
