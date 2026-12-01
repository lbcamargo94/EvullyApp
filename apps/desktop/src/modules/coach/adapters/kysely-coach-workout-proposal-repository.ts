import {
  coachItemOptionsSchema,
  coachPlanSnapshotSchema,
  coachWorkoutChangeSchema,
} from '@evully/contracts';
import type { CoachItemOptions, CoachPlanSnapshot } from '@evully/domain';
import type { Kysely, Selectable } from 'kysely';
import { z } from 'zod';
import type { CoachProposalsTable, DatabaseSchema } from '../../../database/schema';
import type {
  CoachWorkoutDecision,
  CoachWorkoutProposalRecord,
  CoachWorkoutProposalRepository,
} from '../ports/coach-ports';

const changes = (json: string) => z.array(coachWorkoutChangeSchema).parse(JSON.parse(json));

const toRecord = (row: Selectable<CoachProposalsTable>): CoachWorkoutProposalRecord => ({
  id: row.id,
  profileId: row.profile_id,
  conversationId: row.conversation_id,
  messageId: row.message_id,
  promptVersion: row.prompt_version,
  planId: row.base_target_id,
  // The muscle group was a valid one when the snapshot was written.
  base: coachPlanSnapshotSchema.parse(JSON.parse(row.base_json)) as CoachPlanSnapshot,
  options: z
    .array(coachItemOptionsSchema)
    .parse(JSON.parse(row.options_json)) as CoachItemOptions[],
  proposed: changes(row.proposed_json),
  status: row.status,
  applied: row.applied_json === null ? null : changes(row.applied_json),
  createdAt: row.created_at,
  decidedAt: row.decided_at,
});

/**
 * Workout plan proposals share `coach_proposals` with the nutrition ones
 * (kind `workout_plan`; `base_target_id` holds the plan id). Every query
 * filters by `profile_id` (README §6.1).
 */
export class KyselyCoachWorkoutProposalRepository implements CoachWorkoutProposalRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async insert(p: CoachWorkoutProposalRecord): Promise<void> {
    await this.db
      .insertInto('coach_proposals')
      .values({
        id: p.id,
        profile_id: p.profileId,
        conversation_id: p.conversationId,
        message_id: p.messageId,
        kind: 'workout_plan',
        prompt_version: p.promptVersion,
        base_target_id: p.planId,
        base_json: JSON.stringify(p.base),
        options_json: JSON.stringify(p.options),
        proposed_json: JSON.stringify(p.proposed),
        status: p.status,
        applied_json: p.applied === null ? null : JSON.stringify(p.applied),
        target_id: null,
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
      .where('kind', '=', 'workout_plan')
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  }

  async listByConversation(profileId: string, conversationId: string) {
    const rows = await this.db
      .selectFrom('coach_proposals')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('conversation_id', '=', conversationId)
      .where('kind', '=', 'workout_plan')
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return rows.map(toRecord);
  }

  async decide(profileId: string, id: string, d: CoachWorkoutDecision): Promise<boolean> {
    const result = await this.db
      .updateTable('coach_proposals')
      .set({
        status: d.status,
        applied_json: d.applied === null ? null : JSON.stringify(d.applied),
        decided_at: d.decidedAt,
      })
      .where('profile_id', '=', profileId)
      .where('id', '=', id)
      .where('kind', '=', 'workout_plan')
      .where('status', '=', 'open')
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }
}
