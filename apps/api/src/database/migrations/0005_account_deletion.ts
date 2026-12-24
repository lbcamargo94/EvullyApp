import { sql, type Kysely } from 'kysely';

// Account deletion with a grace period (BACKEND.md §6): the request dates on
// the account, and the 6-digit code that confirms it, stored hashed.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('deletion_requested_at', 'timestamptz')
    .addColumn('deletion_due_at', 'timestamptz')
    .execute();
  await db.schema
    .createIndex('users_deletion_due')
    .on('users')
    .column('deletion_due_at')
    .where(sql.ref('deletion_due_at'), 'is not', null)
    .execute();

  await db.schema
    .createTable('account_deletion_codes')
    .addColumn('user_id', 'uuid', (c) => c.primaryKey().references('users.id').onDelete('cascade'))
    .addColumn('code_hash', 'text', (c) => c.notNull())
    .addColumn('sent_at', 'timestamptz', (c) => c.notNull())
    .addColumn('expires_at', 'timestamptz', (c) => c.notNull())
    .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(0))
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('account_deletion_codes').execute();
  await db.schema.dropIndex('users_deletion_due').execute();
  await db.schema
    .alterTable('users')
    .dropColumn('deletion_due_at')
    .dropColumn('deletion_requested_at')
    .execute();
}
