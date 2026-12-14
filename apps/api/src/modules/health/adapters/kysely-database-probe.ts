import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../database/schema';
import type { DatabaseProbe } from '../ports/database-probe';

export class KyselyDatabaseProbe implements DatabaseProbe {
  constructor(private readonly db: Kysely<Database>) {}

  async ping(): Promise<boolean> {
    try {
      await sql`select 1`.execute(this.db);
      return true;
    } catch {
      return false;
    }
  }
}
