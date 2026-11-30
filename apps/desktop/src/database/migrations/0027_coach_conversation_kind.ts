import { type Kysely } from 'kysely';

// Evully Coach summaries (README §21.5, alpha.3): a summary is a conversation
// that starts with the summary request. Older conversations are chats.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('coach_conversations')
    .addColumn('kind', 'text', (c) => c.notNull().defaultTo('chat'))
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('coach_conversations').dropColumn('kind').execute();
}
