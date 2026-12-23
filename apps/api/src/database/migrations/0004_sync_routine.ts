import { sql, type CreateTableBuilder, type Kysely } from 'kysely';

// Nutrition, training, cardio, habits and sleep synced from the devices
// (V2.0 alpha.5, BACKEND.md §7, §8). Same shape as migration 0003: each table
// mirrors the desktop one with native types, `server_version` and the device
// that wrote it. References between records are plain ids: a device sends
// parents first, and the library exercises exist only on the devices. A food
// log and a template item keep a copy of their food (`food`, jsonb). Conflicts
// get a version from the same sequence, so a pull sends them as notices.

type Table = CreateTableBuilder<string, never>;
type Stamps = 'created' | 'updated' | 'deletable';

const double = sql`double precision`;
/** Weight and load, like body weight (BACKEND.md §8). */
const kg = sql`numeric(5,2)`;

function mirror(db: Kysely<unknown>, name: string): Table {
  return db.schema
    .createTable(name)
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('profile_id', 'uuid', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    );
}

function stamps(table: Table, kind: Stamps): Table {
  let dated = table.addColumn('created_at', 'timestamptz', (c) => c.notNull());
  if (kind !== 'created') dated = dated.addColumn('updated_at', 'timestamptz', (c) => c.notNull());
  if (kind === 'deletable') dated = dated.addColumn('deleted_at', 'timestamptz');
  return dated
    .addColumn('server_version', 'bigint', (c) => c.notNull())
    .addColumn('device_id', 'uuid', (c) => c.notNull());
}

function nutrients(table: Table): Table {
  return table
    .addColumn('calories_kcal', double, (c) => c.notNull())
    .addColumn('protein_g', double, (c) => c.notNull())
    .addColumn('carbohydrate_g', double, (c) => c.notNull())
    .addColumn('fat_g', double, (c) => c.notNull())
    .addColumn('fiber_g', double)
    .addColumn('sodium_mg', double);
}

const MIRRORS: [string, (db: Kysely<unknown>) => Table][] = [
  [
    'food_logs',
    (db) =>
      stamps(
        nutrients(
          mirror(db, 'food_logs')
            .addColumn('log_date', 'date', (c) => c.notNull())
            .addColumn('meal_type', 'text', (c) => c.notNull())
            .addColumn('meal_name', 'text')
            .addColumn('food_id', 'uuid', (c) => c.notNull())
            .addColumn('food_snapshot', 'text', (c) => c.notNull())
            .addColumn('quantity', double, (c) => c.notNull()),
        )
          .addColumn('consumed_at', 'timestamptz')
          .addColumn('sort_order', 'integer', (c) => c.notNull())
          .addColumn('food', 'jsonb', (c) => c.notNull()),
        'deletable',
      ),
  ],
  [
    'meal_templates',
    (db) =>
      stamps(
        mirror(db, 'meal_templates').addColumn('name', 'text', (c) => c.notNull()),
        'deletable',
      ),
  ],
  [
    'nutrition_targets',
    (db) =>
      stamps(
        mirror(db, 'nutrition_targets')
          .addColumn('effective_from', 'date', (c) => c.notNull())
          .addColumn('calories_kcal', double, (c) => c.notNull())
          .addColumn('protein_g', double, (c) => c.notNull())
          .addColumn('carbohydrate_g', double)
          .addColumn('fat_g', double)
          .addColumn('water_ml', double)
          .addColumn('reason', 'text')
          .addColumn('source', 'text', (c) => c.notNull()),
        'created',
      ),
  ],
  [
    'water_logs',
    (db) =>
      stamps(
        mirror(db, 'water_logs')
          .addColumn('log_date', 'date', (c) => c.notNull())
          .addColumn('amount_ml', double, (c) => c.notNull())
          .addColumn('logged_at', 'timestamptz', (c) => c.notNull()),
        'deletable',
      ),
  ],
  [
    'exercises',
    (db) =>
      stamps(
        mirror(db, 'exercises')
          .addColumn('code', 'text')
          .addColumn('name', 'text', (c) => c.notNull())
          .addColumn('muscle_group', 'text', (c) => c.notNull())
          .addColumn('secondary_muscles', 'text', (c) => c.notNull())
          .addColumn('equipment', 'text')
          .addColumn('instructions', 'text')
          .addColumn('notes', 'text')
          .addColumn('load_increment_kg', kg)
          .addColumn('is_active', 'smallint', (c) => c.notNull()),
        'updated',
      ),
  ],
  [
    'workout_plans',
    (db) =>
      stamps(
        mirror(db, 'workout_plans')
          .addColumn('name', 'text', (c) => c.notNull())
          .addColumn('status', 'text', (c) => c.notNull()),
        'deletable',
      ),
  ],
  [
    'workout_days',
    (db) =>
      stamps(
        mirror(db, 'workout_days')
          .addColumn('plan_id', 'uuid', (c) => c.notNull())
          .addColumn('name', 'text', (c) => c.notNull())
          .addColumn('weekday', 'smallint')
          .addColumn('sort_order', 'integer', (c) => c.notNull()),
        'deletable',
      ),
  ],
  [
    'workout_plan_exercises',
    (db) =>
      stamps(
        mirror(db, 'workout_plan_exercises')
          .addColumn('workout_day_id', 'uuid', (c) => c.notNull())
          .addColumn('exercise_id', 'uuid', (c) => c.notNull())
          .addColumn('sort_order', 'integer', (c) => c.notNull())
          .addColumn('sets', 'integer', (c) => c.notNull())
          .addColumn('target_type', 'text', (c) => c.notNull())
          .addColumn('min_reps', 'integer')
          .addColumn('max_reps', 'integer')
          .addColumn('min_seconds', 'integer')
          .addColumn('max_seconds', 'integer')
          .addColumn('per_side', 'smallint', (c) => c.notNull())
          .addColumn('min_rir', 'integer')
          .addColumn('max_rir', 'integer')
          .addColumn('min_rest_seconds', 'integer')
          .addColumn('max_rest_seconds', 'integer')
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'workout_sessions',
    (db) =>
      stamps(
        mirror(db, 'workout_sessions')
          .addColumn('workout_day_id', 'uuid')
          .addColumn('started_at', 'timestamptz', (c) => c.notNull())
          .addColumn('finished_at', 'timestamptz')
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'exercise_performances',
    (db) =>
      stamps(
        mirror(db, 'exercise_performances')
          .addColumn('session_id', 'uuid', (c) => c.notNull())
          .addColumn('exercise_id', 'uuid', (c) => c.notNull())
          .addColumn('plan_exercise_id', 'uuid')
          .addColumn('sort_order', 'integer', (c) => c.notNull())
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'exercise_sets',
    (db) =>
      stamps(
        mirror(db, 'exercise_sets')
          .addColumn('performance_id', 'uuid', (c) => c.notNull())
          .addColumn('set_number', 'integer', (c) => c.notNull())
          .addColumn('weight_kg', kg)
          .addColumn('repetitions', 'integer')
          .addColumn('duration_seconds', 'integer')
          .addColumn('rir', 'integer')
          .addColumn('completed', 'smallint', (c) => c.notNull())
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'profile_exercise_settings',
    (db) =>
      stamps(
        mirror(db, 'profile_exercise_settings')
          .addColumn('exercise_id', 'uuid', (c) => c.notNull())
          .addColumn('load_increment_kg', kg),
        'updated',
      ),
  ],
  [
    'cardio_sessions',
    (db) =>
      stamps(
        mirror(db, 'cardio_sessions')
          .addColumn('session_date', 'date', (c) => c.notNull())
          .addColumn('started_at', 'timestamptz', (c) => c.notNull())
          .addColumn('activity_type', 'text', (c) => c.notNull())
          .addColumn('activity_name', 'text')
          .addColumn('duration_minutes', 'integer', (c) => c.notNull())
          .addColumn('distance_km', double)
          .addColumn('steps', 'integer')
          .addColumn('intensity', 'text')
          .addColumn('heart_rate_average', 'integer')
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'cardio_targets',
    (db) =>
      stamps(
        mirror(db, 'cardio_targets')
          .addColumn('effective_from', 'date', (c) => c.notNull())
          .addColumn('sessions_per_week', 'integer')
          .addColumn('minutes_per_week', 'integer'),
        'created',
      ),
  ],
  [
    'habit_definitions',
    (db) =>
      stamps(
        mirror(db, 'habit_definitions')
          .addColumn('name', 'text', (c) => c.notNull())
          .addColumn('type', 'text', (c) => c.notNull())
          .addColumn('unit', 'text')
          .addColumn('target_value', double)
          .addColumn('sort_order', 'integer', (c) => c.notNull())
          .addColumn('is_active', 'smallint', (c) => c.notNull()),
        'updated',
      ),
  ],
  [
    'habit_logs',
    (db) =>
      stamps(
        mirror(db, 'habit_logs')
          .addColumn('habit_definition_id', 'uuid', (c) => c.notNull())
          .addColumn('log_date', 'date', (c) => c.notNull())
          .addColumn('value', double, (c) => c.notNull())
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'sleep_logs',
    (db) =>
      stamps(
        mirror(db, 'sleep_logs')
          .addColumn('sleep_date', 'date', (c) => c.notNull())
          .addColumn('bed_time', 'timestamptz', (c) => c.notNull())
          .addColumn('sleep_time', 'timestamptz')
          .addColumn('wake_time', 'timestamptz', (c) => c.notNull())
          .addColumn('duration_minutes', 'integer', (c) => c.notNull())
          .addColumn('quality', 'integer')
          .addColumn('notes', 'text'),
        'deletable',
      ),
  ],
  [
    'sleep_targets',
    (db) =>
      stamps(
        mirror(db, 'sleep_targets')
          .addColumn('effective_from', 'date', (c) => c.notNull())
          .addColumn('minutes_per_night', 'integer'),
        'created',
      ),
  ],
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const [name, build] of MIRRORS) {
    await build(db).execute();
    await db.schema
      .createIndex(`${name}_profile_version`)
      .on(name)
      .columns(['profile_id', 'server_version'])
      .execute();
  }

  await db.schema
    .createTable('meal_template_items')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('meal_template_id', 'uuid', (c) =>
      c.notNull().references('meal_templates.id').onDelete('cascade'),
    )
    .addColumn('food_id', 'uuid', (c) => c.notNull())
    .addColumn('quantity', double, (c) => c.notNull())
    .addColumn('sort_order', 'integer', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull())
    .addColumn('food', 'jsonb', (c) => c.notNull())
    .execute();
  await db.schema
    .createIndex('meal_template_items_template')
    .on('meal_template_items')
    .column('meal_template_id')
    .execute();

  // Conflicts recorded before this migration have no version and are never sent.
  await db.schema.alterTable('sync_conflicts').addColumn('server_version', 'bigint').execute();
  await db.schema
    .createIndex('sync_conflicts_profile_version')
    .on('sync_conflicts')
    .columns(['profile_id', 'server_version'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('sync_conflicts_profile_version').execute();
  await db.schema.alterTable('sync_conflicts').dropColumn('server_version').execute();
  await db.schema.dropTable('meal_template_items').execute();
  for (const [name] of [...MIRRORS].reverse()) await db.schema.dropTable(name).execute();
}
