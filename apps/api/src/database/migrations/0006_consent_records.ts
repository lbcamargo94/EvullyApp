import { sql, type Kysely } from 'kysely';

// Consent to the terms of use and the privacy policy (BACKEND.md §14): an
// append-only history, and the version in force on the account so every
// session carries it.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('users').addColumn('consent_version', 'text').execute();

  await db.schema
    .createTable('consent_records')
    .addColumn('id', 'uuid', (c) => c.primaryKey())
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('document', 'text', (c) => c.notNull())
    .addColumn('version', 'text', (c) => c.notNull())
    .addColumn('accepted_at', 'timestamptz', (c) => c.notNull())
    .addCheckConstraint('consent_records_document', sql`document in ('terms', 'privacy')`)
    .addUniqueConstraint('consent_records_once', ['user_id', 'document', 'version'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('consent_records').execute();
  await db.schema.alterTable('users').dropColumn('consent_version').execute();
}
