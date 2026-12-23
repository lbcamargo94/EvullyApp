import { sql, type Kysely, type CreateTableBuilder } from 'kysely';

// Body and tracking data synced from the devices (BACKEND.md §7, §8): each
// table mirrors the desktop one with native types, plus `server_version`
// (one global sequence) and the device that wrote it. A weight's tags and a
// measurement session's values are replaced with their parent.

type Table = CreateTableBuilder<string, never>;

function mirror(db: Kysely<unknown>, name: string, idReferencesProfile = false): Table {
  return db.schema
    .createTable(name)
    .addColumn('id', 'uuid', (c) =>
      idReferencesProfile
        ? c.primaryKey().references('profiles.id').onDelete('cascade')
        : c.primaryKey(),
    )
    .addColumn('profile_id', 'uuid', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    );
}

function stamps(table: Table, deletable: boolean): Table {
  const dated = table
    .addColumn('created_at', 'timestamptz', (c) => c.notNull())
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull());
  return (deletable ? dated.addColumn('deleted_at', 'timestamptz') : dated)
    .addColumn('server_version', 'bigint', (c) => c.notNull())
    .addColumn('device_id', 'uuid', (c) => c.notNull());
}

const MIRRORS = [
  'profile_details',
  'projects',
  'profile_questionnaires',
  'tracking_configs',
  'profile_measurement_types',
  'tags',
  'body_weights',
  'body_measurements',
];

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`create sequence sync_version_seq`.execute(db);

  await stamps(
    mirror(db, 'profile_details', true)
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('birth_date', 'date')
      .addColumn('sex', 'text')
      .addColumn('height_cm', sql`numeric(4,1)`)
      .addColumn('unit_system', 'text', (c) => c.notNull()),
    true,
  ).execute();

  await stamps(
    mirror(db, 'projects')
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('objective', 'text', (c) => c.notNull())
      .addColumn('start_date', 'date', (c) => c.notNull())
      .addColumn('target_date', 'date', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('notes', 'text')
      .addColumn('weekly_rate_min_kg', sql`numeric(5,2)`)
      .addColumn('weekly_rate_max_kg', sql`numeric(5,2)`),
    true,
  ).execute();

  await stamps(
    mirror(db, 'profile_questionnaires')
      .addColumn('questionnaire_code', 'text', (c) => c.notNull())
      .addColumn('questionnaire_version', 'text', (c) => c.notNull())
      .addColumn('answers', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('completed_at', 'timestamptz', (c) => c.notNull()),
    false,
  ).execute();

  await stamps(
    mirror(db, 'tracking_configs')
      .addColumn('effective_from', 'date', (c) => c.notNull())
      .addColumn('weight_display', 'text', (c) => c.notNull())
      .addColumn('focus_areas', 'text', (c) => c.notNull())
      .addColumn('enabled_modules', 'text', (c) => c.notNull())
      .addColumn('source', 'text', (c) => c.notNull())
      .addColumn('rule_version', 'text')
      .addColumn('questionnaire_id', 'uuid'),
    false,
  ).execute();

  await stamps(
    mirror(db, 'profile_measurement_types')
      .addColumn('measurement_type_id', 'uuid', (c) => c.notNull())
      .addColumn('sort_order', 'integer', (c) => c.notNull())
      .addColumn('is_active', 'smallint', (c) => c.notNull()),
    false,
  ).execute();

  await stamps(
    mirror(db, 'tags')
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('sort_order', 'integer', (c) => c.notNull()),
    true,
  ).execute();

  await stamps(
    mirror(db, 'body_weights')
      .addColumn('measured_on', 'date', (c) => c.notNull())
      .addColumn('measured_at', 'timestamptz', (c) => c.notNull())
      .addColumn('weight_kg', sql`numeric(5,2)`, (c) => c.notNull())
      .addColumn('notes', 'text'),
    true,
  ).execute();

  await db.schema
    .createTable('body_weight_tags')
    .addColumn('body_weight_id', 'uuid', (c) =>
      c.notNull().references('body_weights.id').onDelete('cascade'),
    )
    .addColumn('tag_id', 'uuid', (c) => c.notNull().references('tags.id').onDelete('cascade'))
    .addPrimaryKeyConstraint('body_weight_tags_pk', ['body_weight_id', 'tag_id'])
    .execute();

  await stamps(
    mirror(db, 'body_measurements')
      .addColumn('measured_on', 'date', (c) => c.notNull())
      .addColumn('measured_at', 'timestamptz', (c) => c.notNull())
      .addColumn('notes', 'text'),
    true,
  ).execute();

  await db.schema
    .createTable('body_measurement_values')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('measurement_id', 'uuid', (c) =>
      c.notNull().references('body_measurements.id').onDelete('cascade'),
    )
    .addColumn('measurement_type_id', 'uuid', (c) => c.notNull())
    .addColumn('value_cm', sql`numeric(4,1)`, (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull())
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull())
    .execute();
  await db.schema
    .createIndex('body_measurement_values_measurement')
    .on('body_measurement_values')
    .column('measurement_id')
    .execute();

  for (const table of MIRRORS) {
    await db.schema
      .createIndex(`${table}_profile_version`)
      .on(table)
      .columns(['profile_id', 'server_version'])
      .execute();
  }

  // Edits that lost to, or replaced, another device's edit (BACKEND.md §7.4).
  await db.schema
    .createTable('sync_conflicts')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('profile_id', 'uuid', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('table_name', 'text', (c) => c.notNull())
    .addColumn('record_id', 'uuid', (c) => c.notNull())
    .addColumn('device_id', 'uuid', (c) => c.notNull())
    .addColumn('kind', 'text', (c) => c.notNull().check(sql`kind in ('edit', 'delete')`))
    .addColumn('discarded', 'jsonb', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull())
    .execute();
  await db.schema
    .createIndex('sync_conflicts_profile')
    .on('sync_conflicts')
    .columns(['profile_id', 'created_at'])
    .execute();

  // A push repeated with the same Idempotency-Key gets the first answer back.
  await db.schema
    .createTable('sync_receipts')
    .addColumn('device_id', 'uuid', (c) => c.notNull().references('devices.id').onDelete('cascade'))
    .addColumn('idempotency_key', 'text', (c) => c.notNull())
    .addColumn('profile_id', 'uuid', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('response', 'jsonb', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull())
    .addPrimaryKeyConstraint('sync_receipts_pk', ['device_id', 'idempotency_key'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const table of [
    'sync_receipts',
    'sync_conflicts',
    'body_measurement_values',
    'body_measurements',
    'body_weight_tags',
    'body_weights',
    'tags',
    'profile_measurement_types',
    'tracking_configs',
    'profile_questionnaires',
    'projects',
    'profile_details',
  ]) {
    await db.schema.dropTable(table).execute();
  }
  await sql`drop sequence sync_version_seq`.execute(db);
}
