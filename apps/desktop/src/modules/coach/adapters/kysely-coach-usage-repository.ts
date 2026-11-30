import type { CoachError } from '@evully/contracts';
import type { Kysely, Selectable } from 'kysely';
import type { AiUsageLogsTable, DatabaseSchema } from '../../../database/schema';
import type { CoachUsageRecord, CoachUsageRepository } from '../ports/coach-ports';

const toRecord = (row: Selectable<AiUsageLogsTable>): CoachUsageRecord => ({
  id: row.id,
  profileId: row.profile_id,
  provider: row.provider,
  model: row.model,
  purpose: row.purpose,
  promptVersion: row.prompt_version,
  inputTokens: row.input_tokens,
  outputTokens: row.output_tokens,
  ok: row.ok === 1,
  error: row.error as CoachError | null,
  createdAt: row.created_at,
});

export class KyselyCoachUsageRepository implements CoachUsageRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async insert(entry: CoachUsageRecord): Promise<void> {
    await this.db
      .insertInto('ai_usage_logs')
      .values({
        id: entry.id,
        profile_id: entry.profileId,
        provider: entry.provider,
        model: entry.model,
        purpose: entry.purpose,
        prompt_version: entry.promptVersion,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        ok: entry.ok ? 1 : 0,
        error: entry.error,
        created_at: entry.createdAt,
        deleted_at: null,
      })
      .execute();
  }

  async list(profileId: string, limit: number): Promise<CoachUsageRecord[]> {
    const rows = await this.db
      .selectFrom('ai_usage_logs')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit)
      .execute();
    return rows.map(toRecord);
  }

  async since(profileId: string, fromIso: string): Promise<CoachUsageRecord[]> {
    const rows = await this.db
      .selectFrom('ai_usage_logs')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('deleted_at', 'is', null)
      .where('created_at', '>=', fromIso)
      .execute();
    return rows.map(toRecord);
  }
}
