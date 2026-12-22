import { sql, type Kysely } from 'kysely';

// Sync of body and tracking (V2.0 alpha.4, BACKEND.md §7.3). Triggers mark a
// synced row `pending` whenever the app changes it, so no repository has to
// know about sync. A write by sync itself changes `sync_state` or
// `server_version` and is left alone. A weight's tags and a session's values
// travel with their parent, so changing them marks the parent. Table list as
// of this migration (SYNC_RECORD_TABLES_BODY of @evully/domain).
const RECORD_TABLES = [
  'profiles',
  'projects',
  'profile_questionnaires',
  'tracking_configs',
  'profile_measurement_types',
  'tags',
  'body_weights',
  'body_measurements',
];

const CHILDREN = [
  { table: 'body_weight_tags', parent: 'body_weights', key: 'body_weight_id' },
  { table: 'body_measurement_values', parent: 'body_measurements', key: 'measurement_id' },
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
  for (const { table, parent, key } of CHILDREN) {
    for (const event of EVENTS) {
      const row = event === 'delete' ? 'old' : 'new';
      await sql
        .raw(
          `create trigger ${table}_sync_${event} after ${event} on ${table}
           begin
             update ${parent} set sync_state = 'pending'
             where id = ${row}.${key} and sync_state = 'synced';
           end`,
        )
        .execute(db);
    }
  }

  await db.schema.alterTable('sync_connections').addColumn('last_synced_at', 'text').execute();
  // Error code of the last failed sync (`account.unreachable`…), never a message.
  await db.schema.alterTable('sync_connections').addColumn('sync_error', 'text').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('sync_connections').dropColumn('sync_error').execute();
  await db.schema.alterTable('sync_connections').dropColumn('last_synced_at').execute();
  for (const { table } of CHILDREN) {
    for (const event of EVENTS) await sql.raw(`drop trigger ${table}_sync_${event}`).execute(db);
  }
  for (const table of RECORD_TABLES) {
    await sql.raw(`drop trigger ${table}_sync_pending`).execute(db);
  }
}
