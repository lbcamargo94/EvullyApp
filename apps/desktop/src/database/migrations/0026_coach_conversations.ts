import { type Kysely } from 'kysely';

// Evully Coach chat (README §21.5): conversations stay in the profile's
// database. Each message the person sent keeps exactly what went with it
// ("ver o que foi enviado"): the prompt version, the context JSON and how many
// earlier messages were sent. Backup and transfer carry them; the data
// export does not.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('coach_conversations')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('profile_id', 'text', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('title', 'text', (c) => c.notNull())
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('updated_at', 'text', (c) => c.notNull())
    .addColumn('deleted_at', 'text')
    .execute();
  await db.schema
    .createIndex('coach_conversations_profile')
    .on('coach_conversations')
    .columns(['profile_id', 'updated_at'])
    .execute();

  await db.schema
    .createTable('coach_messages')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('profile_id', 'text', (c) =>
      c.notNull().references('profiles.id').onDelete('cascade'),
    )
    .addColumn('conversation_id', 'text', (c) =>
      c.notNull().references('coach_conversations.id').onDelete('cascade'),
    )
    .addColumn('role', 'text', (c) => c.notNull())
    .addColumn('content', 'text', (c) => c.notNull())
    .addColumn('prompt_version', 'text')
    .addColumn('context_json', 'text')
    .addColumn('earlier_messages', 'integer')
    .addColumn('model', 'text')
    .addColumn('input_tokens', 'integer')
    .addColumn('output_tokens', 'integer')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('deleted_at', 'text')
    .execute();
  await db.schema
    .createIndex('coach_messages_conversation')
    .on('coach_messages')
    .columns(['profile_id', 'conversation_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('coach_messages').execute();
  await db.schema.dropTable('coach_conversations').execute();
}
