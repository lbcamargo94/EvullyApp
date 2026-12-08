import { type Kysely } from 'kysely';

// Highlighted micronutrients of a food taken from a reference table (README
// §9.10), as JSON per the reference amount, each value with its state. Food
// logs copy them into food_snapshot, so they need no column of their own.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('foods').addColumn('micronutrients', 'text').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('foods').dropColumn('micronutrients').execute();
}
