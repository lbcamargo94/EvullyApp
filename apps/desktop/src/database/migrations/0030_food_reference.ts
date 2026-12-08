import { type Kysely } from 'kysely';

// A catalog food taken from a reference table (README §9.10): the source and
// the food's code in it. The index is not unique: a profile transfer from
// another installation may bring its own copy of the same reference food, and
// "Usar este alimento" reuses the active one (ARCHITECTURE §9).
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('foods').addColumn('reference_source', 'text').execute();
  await db.schema.alterTable('foods').addColumn('reference_code', 'text').execute();
  await db.schema
    .createIndex('foods_reference')
    .on('foods')
    .columns(['reference_source', 'reference_code'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('foods_reference').execute();
  await db.schema.alterTable('foods').dropColumn('reference_code').execute();
  await db.schema.alterTable('foods').dropColumn('reference_source').execute();
}
