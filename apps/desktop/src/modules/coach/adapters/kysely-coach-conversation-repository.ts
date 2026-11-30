import type { Kysely, Selectable } from 'kysely';
import type { CoachMessagesTable, DatabaseSchema } from '../../../database/schema';
import type {
  CoachConversationRepository,
  CoachExchange,
  CoachMessageRecord,
} from '../ports/coach-ports';

const toRecord = (row: Selectable<CoachMessagesTable>): CoachMessageRecord => ({
  id: row.id,
  role: row.role,
  content: row.content,
  promptVersion: row.prompt_version,
  contextJson: row.context_json,
  earlierMessages: row.earlier_messages,
  model: row.model,
  inputTokens: row.input_tokens,
  outputTokens: row.output_tokens,
  createdAt: row.created_at,
});

/** Every query filters by `profile_id` (README §6.1). */
export class KyselyCoachConversationRepository implements CoachConversationRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async list(profileId: string) {
    const rows = await this.db
      .selectFrom('coach_conversations')
      .select(['id', 'title', 'kind', 'created_at', 'updated_at'])
      .where('profile_id', '=', profileId)
      .where('deleted_at', 'is', null)
      .orderBy('updated_at', 'desc')
      .orderBy('id', 'desc')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async get(profileId: string, conversationId: string) {
    const conversation = await this.db
      .selectFrom('coach_conversations')
      .select(['id', 'title', 'kind', 'created_at', 'updated_at'])
      .where('profile_id', '=', profileId)
      .where('id', '=', conversationId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!conversation) return null;
    const messages = await this.db
      .selectFrom('coach_messages')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('conversation_id', '=', conversationId)
      .where('deleted_at', 'is', null)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return {
      id: conversation.id,
      title: conversation.title,
      kind: conversation.kind,
      createdAt: conversation.created_at,
      updatedAt: conversation.updated_at,
      messages: messages.map(toRecord),
    };
  }

  async append(profileId: string, exchange: CoachExchange): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      if (exchange.newConversation) {
        await trx
          .insertInto('coach_conversations')
          .values({
            id: exchange.conversationId,
            profile_id: profileId,
            title: exchange.newConversation.title,
            kind: exchange.newConversation.kind,
            created_at: exchange.at,
            updated_at: exchange.at,
            deleted_at: null,
          })
          .execute();
      } else {
        await trx
          .updateTable('coach_conversations')
          .set({ updated_at: exchange.at })
          .where('profile_id', '=', profileId)
          .where('id', '=', exchange.conversationId)
          .execute();
      }
      await trx
        .insertInto('coach_messages')
        .values(
          exchange.messages.map((m) => ({
            id: m.id,
            profile_id: profileId,
            conversation_id: exchange.conversationId,
            role: m.role,
            content: m.content,
            prompt_version: m.promptVersion,
            context_json: m.contextJson,
            earlier_messages: m.earlierMessages,
            model: m.model,
            input_tokens: m.inputTokens,
            output_tokens: m.outputTokens,
            created_at: m.createdAt,
            deleted_at: null,
          })),
        )
        .execute();
    });
  }

  async softDelete(profileId: string, conversationId: string, at: string): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('coach_messages')
        .set({ deleted_at: at })
        .where('profile_id', '=', profileId)
        .where('conversation_id', '=', conversationId)
        .where('deleted_at', 'is', null)
        .execute();
      await trx
        .updateTable('coach_conversations')
        .set({ deleted_at: at })
        .where('profile_id', '=', profileId)
        .where('id', '=', conversationId)
        .execute();
    });
  }
}
