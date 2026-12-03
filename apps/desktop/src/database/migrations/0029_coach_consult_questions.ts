import { type Kysely } from 'kysely';

// Questions the person wants to take to the consultation (README §21.6),
// printed on the opening page of the report for the professional. Soft
// delete only.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('coach_consult_questions')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('profile_id', 'text', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('text', 'text', (c) => c.notNull())
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('deleted_at', 'text')
    .execute();
  await db.schema
    .createIndex('coach_consult_questions_profile')
    .on('coach_consult_questions')
    .columns(['profile_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('coach_consult_questions').execute();
}
