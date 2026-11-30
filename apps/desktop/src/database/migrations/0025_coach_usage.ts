import { type Kysely } from 'kysely';

// Evully Coach AI (README §21.4): one row per call to the AI provider, with
// what it cost in tokens and why it was made, never the content of the call.
// The API key is not here: it lives outside the database, encrypted by
// Windows (SECURITY.md §2.5).
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('ai_usage_logs')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('profile_id', 'text', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('provider', 'text', (c) => c.notNull())
    .addColumn('model', 'text')
    .addColumn('purpose', 'text', (c) => c.notNull())
    .addColumn('prompt_version', 'text')
    .addColumn('input_tokens', 'integer')
    .addColumn('output_tokens', 'integer')
    .addColumn('ok', 'integer', (c) => c.notNull())
    .addColumn('error', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('deleted_at', 'text')
    .execute();
  await db.schema
    .createIndex('ai_usage_logs_profile')
    .on('ai_usage_logs')
    .columns(['profile_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('ai_usage_logs').execute();
}
