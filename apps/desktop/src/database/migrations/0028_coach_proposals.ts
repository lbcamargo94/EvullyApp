import { type Kysely } from 'kysely';

// Evully Coach proposals (README §21.5, alpha.4): a nutrition target proposed
// in a conversation and the person's decision. The options were computed by
// the app; the AI only picked one of each. Accepting saves a new target with
// source 'coach' (README §9.6) and keeps its id here.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('coach_proposals')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('profile_id', 'text', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('conversation_id', 'text', (c) =>
      c.notNull().references('coach_conversations.id').onDelete('cascade'),
    )
    .addColumn('message_id', 'text', (c) => c.notNull())
    .addColumn('kind', 'text', (c) => c.notNull())
    .addColumn('prompt_version', 'text', (c) => c.notNull())
    .addColumn('base_target_id', 'text', (c) => c.notNull())
    .addColumn('base_json', 'text', (c) => c.notNull())
    .addColumn('options_json', 'text', (c) => c.notNull())
    .addColumn('proposed_json', 'text', (c) => c.notNull())
    .addColumn('status', 'text', (c) => c.notNull())
    .addColumn('applied_json', 'text')
    .addColumn('target_id', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('decided_at', 'text')
    .execute();
  await db.schema
    .createIndex('coach_proposals_conversation')
    .on('coach_proposals')
    .columns(['profile_id', 'conversation_id'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('coach_proposals').execute();
}
