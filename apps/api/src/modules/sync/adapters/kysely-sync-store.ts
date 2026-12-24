import {
  syncNoticeSchema,
  syncPulledChangeSchema,
  syncPushResultSchema,
  type SyncNotice,
  type SyncPulledChange,
  type SyncPullResult,
  type SyncPushResult,
  type SyncRecord,
  type SyncRecordTable,
} from '@evully/contracts';
import { SYNC_RECORD_TABLES, ValidationError } from '@evully/domain';
import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../database/schema';
import type {
  StoredRecord,
  SyncConflictEntry,
  SyncReceipt,
  SyncStore,
  SyncTransaction,
} from '../ports/sync-store';

// The mirror tables are reached by name, from the record's table (migrations 0003, 0004).
type Row = Record<string, unknown>;
type MirrorDatabase = Record<string, Row>;

/** Server table of each record; the profile's data sits beside the account's `profiles`. */
const serverTable = (table: SyncRecordTable) => (table === 'profiles' ? 'profile_details' : table);

/** numeric columns come back from pg as text. */
const NUMERIC_COLUMNS = new Set([
  'height_cm',
  'weekly_rate_min_kg',
  'weekly_rate_max_kg',
  'weight_kg',
  'value_cm',
  'load_increment_kg',
]);
const SERVER_ONLY_COLUMNS = new Set([
  'server_version',
  'device_id',
  'measurement_id',
  'meal_template_id',
]);
const CHILD_FIELDS = new Set(['tagIds', 'values', 'items']);
/** jsonb columns: a copy of the food (BACKEND.md §7.3). */
const JSON_FIELDS = new Set(['food']);

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function toRow(data: object): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(data)) {
    if (CHILD_FIELDS.has(key)) continue;
    row[snake(key)] = JSON_FIELDS.has(key) ? JSON.stringify(value) : value;
  }
  return row;
}

function fromRow(row: Row, omit: readonly string[] = []): Row {
  const data: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (SERVER_ONLY_COLUMNS.has(key) || omit.includes(key)) continue;
    if (value instanceof Date) data[camel(key)] = value.toISOString();
    else if (NUMERIC_COLUMNS.has(key) && value !== null) data[camel(key)] = Number(value);
    else data[camel(key)] = value;
  }
  return data;
}

function isPgError(error: unknown, codes: string[]): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    codes.includes(String((error as { code: unknown }).code))
  );
}

/** Child rows replaced with their parent, and the record field that carries them. */
const CHILD_TABLES: Partial<
  Record<SyncRecordTable, { table: string; key: string; field: 'values' | 'items' }>
> = {
  body_measurements: { table: 'body_measurement_values', key: 'measurement_id', field: 'values' },
  meal_templates: { table: 'meal_template_items', key: 'meal_template_id', field: 'items' },
};

/** The child rows a record carries: a weight's tag ids, a session's values, a template's items. */
async function childrenOf(
  db: Kysely<MirrorDatabase>,
  table: SyncRecordTable,
  ids: string[],
): Promise<Map<string, unknown[]>> {
  const children = new Map<string, unknown[]>(ids.map((id) => [id, []]));
  if (!ids.length) return children;
  if (table === 'body_weights') {
    const links = await db
      .selectFrom('body_weight_tags')
      .selectAll()
      .where('body_weight_id', 'in', ids)
      .orderBy('tag_id')
      .execute();
    for (const link of links) children.get(String(link['body_weight_id']))?.push(link['tag_id']);
  }
  const owned = CHILD_TABLES[table];
  if (owned) {
    const rows = await db
      .selectFrom(owned.table)
      .selectAll()
      .where(owned.key, 'in', ids)
      .orderBy('id')
      .execute();
    for (const row of rows) children.get(String(row[owned.key]))?.push(fromRow(row));
  }
  return children;
}

/** Builds the pulled change of each row, with its children. */
async function changesOf(
  db: Kysely<MirrorDatabase>,
  table: SyncRecordTable,
  rows: Row[],
): Promise<SyncPulledChange[]> {
  const children = await childrenOf(
    db,
    table,
    rows.map((row) => String(row['id'])),
  );
  const field = table === 'body_weights' ? 'tagIds' : CHILD_TABLES[table]?.field;
  return rows.map((row) => {
    const data = fromRow(row, table === 'profiles' ? ['profile_id'] : []);
    if (field) data[field] = children.get(String(row['id'])) ?? [];
    return syncPulledChangeSchema.parse({
      table,
      serverVersion: Number(row['server_version']),
      data,
    });
  });
}

function noticeOf(row: Row): SyncNotice {
  return syncNoticeSchema.parse({
    id: row['id'],
    table: row['table_name'],
    recordId: row['record_id'],
    kind: row['kind'],
    serverVersion: Number(row['server_version']),
    occurredAt: (row['created_at'] as Date).toISOString(),
  });
}

class KyselySyncTransaction implements SyncTransaction {
  private readonly mirror: Kysely<MirrorDatabase>;

  constructor(private readonly trx: Transaction<Database>) {
    this.mirror = trx as unknown as Kysely<MirrorDatabase>;
  }

  async receipt(deviceId: string, idempotencyKey: string): Promise<SyncPushResult | null> {
    const row = await this.trx
      .selectFrom('sync_receipts')
      .select('response')
      .where('device_id', '=', deviceId)
      .where('idempotency_key', '=', idempotencyKey)
      .executeTakeFirst();
    return row ? syncPushResultSchema.parse(row.response) : null;
  }

  async saveReceipt(receipt: SyncReceipt): Promise<void> {
    await this.trx
      .insertInto('sync_receipts')
      .values({
        device_id: receipt.deviceId,
        idempotency_key: receipt.idempotencyKey,
        profile_id: receipt.profileId,
        response: JSON.stringify(receipt.response),
        created_at: receipt.now,
      })
      .execute();
  }

  async current(table: SyncRecordTable, id: string): Promise<StoredRecord | null> {
    const row = await this.mirror
      .selectFrom(serverTable(table))
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) return null;
    return {
      profileId: String(row['profile_id']),
      serverVersion: Number(row['server_version']),
      deleted: row['deleted_at'] !== undefined && row['deleted_at'] !== null,
    };
  }

  async write(
    table: SyncRecordTable,
    profileId: string,
    data: SyncRecord,
    deviceId: string,
  ): Promise<number> {
    const version = await this.nextVersion();
    const values: Row = {
      ...toRow(data),
      profile_id: profileId,
      server_version: version,
      device_id: deviceId,
    };
    // The id and the owning profile never change on update.
    const changes = Object.fromEntries(
      Object.entries(values).filter(([key]) => key !== 'id' && key !== 'profile_id'),
    );
    await this.mirror
      .insertInto(serverTable(table))
      .values(values)
      .onConflict((oc) => oc.column('id').doUpdateSet(changes))
      .execute();
    if ('tagIds' in data) await this.replaceTags(profileId, data.id, data.tagIds);
    const owned = CHILD_TABLES[table];
    if (owned && owned.field in data) {
      await this.replaceChildren(
        owned,
        data.id,
        (data as unknown as Record<string, object[] | undefined>)[owned.field],
      );
    }
    return version;
  }

  private async nextVersion(): Promise<number> {
    const { rows } = await sql<{
      version: string;
    }>`select nextval('sync_version_seq') as version`.execute(this.trx);
    return Number(rows[0]?.version);
  }

  async read(table: SyncRecordTable, id: string): Promise<SyncPulledChange> {
    const rows = await this.mirror
      .selectFrom(serverTable(table))
      .selectAll()
      .where('id', '=', id)
      .execute();
    const [change] = await changesOf(this.mirror, table, rows);
    if (!change) throw new Error('Record vanished inside its transaction');
    return change;
  }

  async recordConflict(conflict: SyncConflictEntry): Promise<void> {
    await this.trx
      .insertInto('sync_conflicts')
      .values({
        id: conflict.id,
        profile_id: conflict.profileId,
        table_name: conflict.table,
        record_id: conflict.recordId,
        device_id: conflict.deviceId,
        kind: conflict.kind,
        discarded: JSON.stringify(conflict.discarded),
        created_at: conflict.now,
        server_version: await this.nextVersion(),
      })
      .execute();
  }

  private async replaceTags(profileId: string, weightId: string, tagIds: string[]): Promise<void> {
    const unique = [...new Set(tagIds)];
    if (unique.length) {
      // A tag of another profile would leak across profiles (BACKEND.md §4.2).
      const owned = await this.mirror
        .selectFrom('tags')
        .select('id')
        .where('id', 'in', unique)
        .where('profile_id', '=', profileId)
        .execute();
      if (owned.length !== unique.length) {
        throw new ValidationError('sync.invalid_reference', 'A tag is missing or not this profile');
      }
    }
    await this.mirror
      .deleteFrom('body_weight_tags')
      .where('body_weight_id', '=', weightId)
      .execute();
    if (unique.length) {
      await this.mirror
        .insertInto('body_weight_tags')
        .values(unique.map((tagId) => ({ body_weight_id: weightId, tag_id: tagId })))
        .execute();
    }
  }

  private async replaceChildren(
    owned: { table: string; key: string },
    parentId: string,
    children: object[] | undefined,
  ): Promise<void> {
    await this.mirror.deleteFrom(owned.table).where(owned.key, '=', parentId).execute();
    if (children?.length) {
      await this.mirror
        .insertInto(owned.table)
        .values(children.map((child) => ({ ...toRow(child), [owned.key]: parentId })))
        .execute();
    }
  }
}

export class KyselySyncStore implements SyncStore {
  constructor(private readonly db: Kysely<Database>) {}

  async inProfileTransaction<T>(
    profileId: string,
    work: (tx: SyncTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.db.transaction().execute(async (trx) => {
        await sql`select id from profiles where id = ${profileId} for update`.execute(trx);
        return work(new KyselySyncTransaction(trx));
      });
    } catch (error) {
      // 23503 foreign key, 23505 unique: a reference to a missing or foreign record.
      if (isPgError(error, ['23503', '23505'])) {
        throw new ValidationError('sync.invalid_reference', 'A change references a missing record');
      }
      throw error;
    }
  }

  async changesSince(profileId: string, cursor: number, limit: number): Promise<SyncPullResult> {
    const mirror = this.db as unknown as Kysely<MirrorDatabase>;
    const found: { table: SyncRecordTable | 'notice'; row: Row; version: number }[] = [];
    let tableFull = false;
    for (const table of [...SYNC_RECORD_TABLES, 'notice'] as const) {
      const rows = await mirror
        .selectFrom(table === 'notice' ? 'sync_conflicts' : serverTable(table))
        .selectAll()
        .where('profile_id', '=', profileId)
        .where('server_version', '>', cursor)
        .orderBy('server_version')
        .limit(limit)
        .execute();
      if (rows.length === limit) tableFull = true;
      for (const row of rows) found.push({ table, row, version: Number(row['server_version']) });
    }
    found.sort((a, b) => a.version - b.version);
    const taken = found.slice(0, limit);
    const changes: SyncPulledChange[] = [];
    for (const table of SYNC_RECORD_TABLES) {
      const rows = taken.filter((item) => item.table === table).map((item) => item.row);
      if (rows.length) changes.push(...(await changesOf(mirror, table, rows)));
    }
    changes.sort((a, b) => a.serverVersion - b.serverVersion);
    const notices = taken
      .filter((item) => item.table === 'notice')
      .map((item) => noticeOf(item.row));
    return {
      changes,
      notices,
      nextCursor: taken.at(-1)?.version ?? cursor,
      hasMore: found.length > limit || tableFull,
    };
  }
}
