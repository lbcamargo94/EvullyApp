import type { Kysely } from 'kysely';
import type { DatabaseSchema } from '../../../database/schema';
import type { ConsultQuestionRecord, ConsultQuestionRepository } from '../ports/coach-ports';

export class KyselyConsultQuestionRepository implements ConsultQuestionRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async list(profileId: string): Promise<ConsultQuestionRecord[]> {
    const rows = await this.db
      .selectFrom('coach_consult_questions')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.created_at }));
  }

  async insert(profileId: string, question: ConsultQuestionRecord): Promise<void> {
    await this.db
      .insertInto('coach_consult_questions')
      .values({
        id: question.id,
        profile_id: profileId,
        text: question.text,
        created_at: question.createdAt,
        deleted_at: null,
      })
      .execute();
  }

  async softDelete(profileId: string, id: string, at: string): Promise<boolean> {
    const result = await this.db
      .updateTable('coach_consult_questions')
      .set({ deleted_at: at })
      .where('profile_id', '=', profileId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }
}
