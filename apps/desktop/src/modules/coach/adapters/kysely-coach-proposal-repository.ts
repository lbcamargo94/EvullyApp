import { coachTargetOptionsSchema, coachTargetValuesSchema } from '@evully/contracts';
import type { Kysely, Selectable } from 'kysely';
import type { CoachProposalsTable, DatabaseSchema } from '../../../database/schema';
import type {
  CoachProposalDecision,
  CoachProposalRecord,
  CoachProposalRepository,
} from '../ports/coach-ports';

const values = (json: string) => coachTargetValuesSchema.parse(JSON.parse(json));

const toRecord = (row: Selectable<CoachProposalsTable>): CoachProposalRecord => ({
  id: row.id,
  profileId: row.profile_id,
  conversationId: row.conversation_id,
  messageId: row.message_id,
  promptVersion: row.prompt_version,
  baseTargetId: row.base_target_id,
  base: values(row.base_json),
  options: coachTargetOptionsSchema.parse(JSON.parse(row.options_json)),
  proposed: values(row.proposed_json),
  status: row.status,
  applied: row.applied_json === null ? null : values(row.applied_json),
  targetId: row.target_id,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
});

/** Every query filters by `profile_id` (README §6.1). */
export class KyselyCoachProposalRepository implements CoachProposalRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async insert(p: CoachProposalRecord): Promise<void> {
    await this.db
      .insertInto('coach_proposals')
      .values({
        id: p.id,
        profile_id: p.profileId,
        conversation_id: p.conversationId,
        message_id: p.messageId,
        kind: 'nutrition_target',
        prompt_version: p.promptVersion,
        base_target_id: p.baseTargetId,
        base_json: JSON.stringify(p.base),
        options_json: JSON.stringify(p.options),
        proposed_json: JSON.stringify(p.proposed),
        status: p.status,
        applied_json: p.applied === null ? null : JSON.stringify(p.applied),
        target_id: p.targetId,
        created_at: p.createdAt,
        decided_at: p.decidedAt,
      })
      .execute();
  }

  async get(profileId: string, id: string) {
    const row = await this.db
      .selectFrom('coach_proposals')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('id', '=', id)
      .where('kind', '=', 'nutrition_target')
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  }

  async listByConversation(profileId: string, conversationId: string) {
    const rows = await this.db
      .selectFrom('coach_proposals')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('conversation_id', '=', conversationId)
      .where('kind', '=', 'nutrition_target')
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return rows.map(toRecord);
  }

  async decide(profileId: string, id: string, d: CoachProposalDecision): Promise<boolean> {
    const result = await this.db
      .updateTable('coach_proposals')
      .set({
        status: d.status,
        applied_json: d.applied === null ? null : JSON.stringify(d.applied),
        target_id: d.targetId,
        decided_at: d.decidedAt,
      })
      .where('profile_id', '=', profileId)
      .where('id', '=', id)
      .where('kind', '=', 'nutrition_target')
      .where('status', '=', 'open')
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }
}
