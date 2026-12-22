import { sql, type Kysely } from 'kysely';
import type { DatabaseSchema, SyncColumns } from '../../../database/schema';
import {
  CHILD_PARENT,
  PROFILE_EXPORT_TABLES,
  type ExportRepository,
  type ProfileTables,
  type SharedIds,
} from '../ports/export-ports';

/**
 * Sync bookkeeping belongs to this computer (BACKEND.md §7.1): exports and
 * transfers leave it out, so a transferred profile arrives `pending`.
 */
function withoutSyncColumns<T extends object>(row: T): Omit<T, keyof SyncColumns> {
  const copy = { ...row } as unknown as Record<string, unknown>;
  delete copy['server_version'];
  delete copy['sync_state'];
  return copy as unknown as Omit<T, keyof SyncColumns>;
}

/** The PDF bytes as base64, so the transfer's `profile.json` can carry them (README §14.4). */
const withBase64Content = (row: Record<string, unknown>) => ({
  ...row,
  content: Buffer.from(row.content as Uint8Array).toString('base64'),
});

export class KyselyExportRepository implements ExportRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  profile(profileId: string) {
    return this.db
      .selectFrom('profiles')
      .selectAll()
      .where('id', '=', profileId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
      .then((row) => (row ? withoutSyncColumns(row) : null));
  }

  async profileRows(profileId: string): Promise<ProfileTables> {
    const tables: Partial<Record<keyof ProfileTables, unknown[]>> = {};
    // Table names are constants of this module, never user input.
    for (const table of PROFILE_EXPORT_TABLES) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT * FROM ${sql.table(table)} WHERE profile_id = ${profileId} ORDER BY id
      `.execute(this.db);
      tables[table] =
        table === 'health_documents'
          ? rows.map(withBase64Content)
          : rows.map((row) => withoutSyncColumns(row));
    }
    for (const [table, { parent, column }] of Object.entries(CHILD_PARENT)) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT c.* FROM ${sql.table(table)} c
        JOIN ${sql.table(parent)} p ON p.id = c.${sql.ref(column)}
        WHERE p.profile_id = ${profileId}
        ORDER BY c.${sql.ref(column)}
      `.execute(this.db);
      tables[table as keyof ProfileTables] = rows.map((row) => withoutSyncColumns(row));
    }
    return tables as ProfileTables;
  }

  async sharedRows({ foodIds, measurementTypeIds, exerciseIds }: SharedIds) {
    const [foods, measurementTypes, exercises] = await Promise.all([
      foodIds.length
        ? this.db.selectFrom('foods').selectAll().where('id', 'in', foodIds).orderBy('id').execute()
        : [],
      measurementTypeIds.length
        ? this.db
            .selectFrom('measurement_types')
            .selectAll()
            .where('id', 'in', measurementTypeIds)
            .orderBy('sort_order')
            .execute()
        : [],
      exerciseIds.length
        ? this.db
            .selectFrom('exercises')
            .selectAll()
            .where('profile_id', 'is', null)
            .where('id', 'in', exerciseIds)
            .orderBy('id')
            .execute()
        : [],
    ]);
    return {
      foods,
      measurement_types: measurementTypes,
      exercises: exercises.map((row) => withoutSyncColumns(row)),
    };
  }
}
