import {
  syncPushChangeSchema,
  type AccountSyncNotice,
  type SyncFoodRecord,
  type SyncNotice,
  type SyncPulledChange,
  type SyncPushChange,
  type SyncRecordTable,
} from '@evully/contracts';
import { keepsOldestRecord, SYNC_RECORD_TABLES, type SyncNoticeKind } from '@evully/domain';
import { sql, type Kysely, type Transaction } from 'kysely';
import type { Clock, IdGenerator } from '../../shared/ports';
import type { DatabaseSchema } from '../../../database/schema';
import type { LocalSyncStore, SyncAck, SyncConnection } from '../ports/account-ports';

// Synced tables are reached by name (BACKEND.md §7.3); each record is the
// camelCase copy of its row. Pending rows come from the triggers of migrations
// 0033 and 0034; rows written here say `synced` themselves, so the triggers
// skip them.
type Row = Record<string, unknown>;
type LooseDatabase = Record<string, Row>;
type Db = Kysely<LooseDatabase>;

/** Bookkeeping, the avatar file and the parent key of child rows stay on this computer. */
const LOCAL_COLUMNS = new Set([
  'server_version',
  'sync_state',
  'avatar_path',
  'measurement_id',
  'meal_template_id',
]);
/** Record fields that are not columns of the row: children and the food copy. */
const CHILD_FIELDS = new Set(['tagIds', 'values', 'items', 'food']);
const ORDER: readonly SyncRecordTable[] = SYNC_RECORD_TABLES;
/** Insert-only rows without `updated_at`: their creation stamp tells whether they changed. */
const NO_UPDATED_AT = new Set<SyncRecordTable>([
  'nutrition_targets',
  'cardio_targets',
  'sleep_targets',
]);
/** At most one row per profile and key: each device keeps the oldest (BACKEND.md §7.4). */
const UNIQUE_KEYS: Partial<Record<SyncRecordTable, string>> = {
  profile_measurement_types: 'measurement_type_id',
  profile_exercise_settings: 'exercise_id',
};
/** Child rows replaced with their parent, and the record field that carries them. */
const CHILD_TABLES: Partial<
  Record<SyncRecordTable, { table: string; key: string; field: 'values' | 'items' }>
> = {
  body_measurements: { table: 'body_measurement_values', key: 'measurement_id', field: 'values' },
  meal_templates: { table: 'meal_template_items', key: 'meal_template_id', field: 'items' },
};
/** The local date a notice shows for a record, when it has one. */
const DATE_COLUMNS: Partial<Record<SyncRecordTable, string>> = {
  projects: 'start_date',
  body_weights: 'measured_on',
  body_measurements: 'measured_on',
  food_logs: 'log_date',
  water_logs: 'log_date',
  nutrition_targets: 'effective_from',
  cardio_sessions: 'session_date',
  cardio_targets: 'effective_from',
  habit_logs: 'log_date',
  sleep_logs: 'sleep_date',
  sleep_targets: 'effective_from',
};
const NOTICE_LIST_LIMIT = 50;

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const ownerColumn = (table: SyncRecordTable) => (table === 'profiles' ? 'id' : 'profile_id');
const stampColumn = (table: SyncRecordTable) =>
  NO_UPDATED_AT.has(table) ? 'created_at' : 'updated_at';

/** What a write needs besides the database: the time and ids of notices made here. */
interface WriteContext {
  now: string;
  newId: () => string;
}

function toRecord(row: Row): Row {
  const record: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (!LOCAL_COLUMNS.has(key)) record[camel(key)] = value;
  }
  return record;
}

function toRow(data: object): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(data)) {
    if (!CHILD_FIELDS.has(key)) row[snake(key)] = value;
  }
  return row;
}

function profileOf(change: SyncPulledChange | SyncPushChange): string {
  return change.table === 'profiles' ? change.data.id : change.data.profileId;
}

function sentStamp(change: SyncPushChange): string {
  return 'updatedAt' in change.data ? change.data.updatedAt : change.data.createdAt;
}

async function foodsById(db: Db, ids: unknown[]): Promise<Map<string, Row>> {
  if (!ids.length) return new Map();
  const rows = await db
    .selectFrom('foods')
    .selectAll()
    .where('id', 'in', [...new Set(ids.map(String))])
    .execute();
  return new Map(rows.map((row) => [String(row['id']), toRecord(row)]));
}

/** The child rows each record carries, by parent id: tag ids, values or template items. */
async function childrenOf(
  db: Db,
  table: SyncRecordTable,
  ids: string[],
): Promise<Map<string, unknown[]>> {
  const children = new Map<string, unknown[]>(ids.map((id) => [id, []]));
  if (!ids.length) return children;
  if (table === 'body_weights') {
    const links = await db
      .selectFrom('body_weight_tags')
      .select(['body_weight_id', 'tag_id'])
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
    const foods = await foodsById(
      db,
      rows.map((row) => row['food_id']).filter((id) => id !== undefined),
    );
    for (const row of rows) {
      const record = toRecord(row);
      if (row['food_id'] !== undefined) record['food'] = foods.get(String(row['food_id']));
      children.get(String(row[owned.key]))?.push(record);
    }
  }
  return children;
}

/** Records of the rows, each with its children and, for a food log, its food. */
async function recordsOf(db: Db, table: SyncRecordTable, rows: Row[]): Promise<Row[]> {
  const children = await childrenOf(
    db,
    table,
    rows.map((row) => String(row['id'])),
  );
  const field = table === 'body_weights' ? 'tagIds' : CHILD_TABLES[table]?.field;
  const foods =
    table === 'food_logs'
      ? await foodsById(
          db,
          rows.map((row) => row['food_id']),
        )
      : new Map<string, Row>();
  return rows.map((row) => {
    const record = toRecord(row);
    if (field) record[field] = children.get(String(row['id'])) ?? [];
    if (table === 'food_logs') record['food'] = foods.get(String(row['food_id']));
    return record;
  });
}

async function addNotice(
  db: Db,
  profileId: string,
  notice: { id: string; table: string; recordId: string; kind: SyncNoticeKind; at: string },
): Promise<void> {
  const column = DATE_COLUMNS[notice.table as SyncRecordTable];
  const record = column
    ? await db
        .selectFrom(notice.table)
        .select(column)
        .where('id', '=', notice.recordId)
        .executeTakeFirst()
    : undefined;
  const date = record?.[column ?? ''];
  await db
    .insertInto('sync_notices')
    .values({
      id: notice.id,
      profile_id: profileId,
      table_name: notice.table,
      record_id: notice.recordId,
      kind: notice.kind,
      record_date: typeof date === 'string' ? date.slice(0, 10) : null,
      occurred_at: notice.at,
      dismissed_at: null,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .execute();
}

/**
 * A record unique per profile and key (a measurement type, an exercise's
 * settings) received while this computer has another one: the oldest id
 * stays, the other row is removed here. Returns whether to write the record.
 */
async function keepsUnique(
  db: Db,
  table: SyncRecordTable,
  profileId: string,
  data: Row,
): Promise<boolean> {
  const column = UNIQUE_KEYS[table];
  if (!column) return true;
  const other = await db
    .selectFrom(table)
    .select('id')
    .where('profile_id', '=', profileId)
    .where(column, '=', data[camel(column)] as string)
    .where('id', '!=', data['id'] as string)
    .executeTakeFirst();
  if (!other) return true;
  if (!keepsOldestRecord(String(data['id']), String(other['id']))) return false;
  await db
    .deleteFrom(table)
    .where('id', '=', other['id'] as string)
    .execute();
  return true;
}

/**
 * One night of sleep per date (README §9.8): when two devices recorded the
 * same night, the oldest record stays and the other is deleted, here and then
 * everywhere, with a notice. Returns the columns that delete the received one.
 */
async function settleSleepNight(
  db: Db,
  profileId: string,
  change: SyncPulledChange,
  ctx: WriteContext,
): Promise<Row> {
  if (change.table !== 'sleep_logs' || change.data.deletedAt !== null) return {};
  const { id, sleepDate } = change.data;
  const other = await db
    .selectFrom('sleep_logs')
    .select('id')
    .where('profile_id', '=', profileId)
    .where('sleep_date', '=', sleepDate)
    .where('deleted_at', 'is', null)
    .where('id', '!=', id)
    .executeTakeFirst();
  if (!other) return {};
  const keepIncoming = keepsOldestRecord(id, String(other['id']));
  const loser = keepIncoming ? String(other['id']) : id;
  const deletion = { deleted_at: ctx.now, updated_at: ctx.now, sync_state: 'pending' };
  if (keepIncoming) {
    await db.updateTable('sleep_logs').set(deletion).where('id', '=', loser).execute();
  }
  await addNotice(db, profileId, {
    id: ctx.newId(),
    table: 'sleep_logs',
    recordId: loser,
    kind: 'duplicate',
    at: ctx.now,
  });
  return keepIncoming ? {} : deletion;
}

/** Foods a received record uses and this computer lacks; an existing food is never changed. */
async function ensureFoods(db: Db, change: SyncPulledChange): Promise<void> {
  const foods: SyncFoodRecord[] = [];
  if (change.table === 'food_logs') foods.push(change.data.food);
  if (change.table === 'meal_templates') foods.push(...change.data.items.map((item) => item.food));
  const present = await foodsById(
    db,
    foods.map((food) => food.id),
  );
  const missing = new Map(foods.filter((food) => !present.has(food.id)).map((f) => [f.id, f]));
  for (const food of missing.values()) await db.insertInto('foods').values(toRow(food)).execute();
}

async function replaceChildren(db: Db, change: SyncPulledChange): Promise<void> {
  if (change.table === 'body_weights') {
    const { id, tagIds, updatedAt } = change.data;
    await db.deleteFrom('body_weight_tags').where('body_weight_id', '=', id).execute();
    if (tagIds.length) {
      await db
        .insertInto('body_weight_tags')
        .values(
          tagIds.map((tagId) => ({ body_weight_id: id, tag_id: tagId, created_at: updatedAt })),
        )
        .execute();
    }
    return;
  }
  const owned = CHILD_TABLES[change.table];
  if (!owned) return;
  const children = (change.data as unknown as Record<string, object[]>)[owned.field] ?? [];
  await db.deleteFrom(owned.table).where(owned.key, '=', change.data.id).execute();
  if (children.length) {
    await db
      .insertInto(owned.table)
      .values(children.map((child) => ({ ...toRow(child), [owned.key]: change.data.id })))
      .execute();
  }
}

/**
 * Whether a received record replaces the local row: never a row of another
 * profile; without `force`, never local changes not sent yet; never the same
 * version again (its own change coming back).
 */
function takesRemote(
  local: Row,
  owner: string,
  profileId: string,
  serverVersion: number,
  force: boolean,
): boolean {
  if (local[owner] !== profileId) return false;
  if (local['sync_state'] === 'pending') return force;
  return local['server_version'] !== serverVersion;
}

/**
 * Writes one received record as `synced`. Without `force`, a row with local
 * changes not sent yet is kept as it is.
 */
async function writeChange(
  db: Db,
  profileId: string,
  change: SyncPulledChange,
  force: boolean,
  ctx: WriteContext,
): Promise<void> {
  const { table, data } = change;
  if (profileOf(change) !== profileId) return;
  const owner = ownerColumn(table);
  const local = await db
    .selectFrom(table)
    .select(['sync_state', 'server_version', owner])
    .where('id', '=', data.id)
    .executeTakeFirst();
  if (local && !takesRemote(local, owner, profileId, change.serverVersion, force)) return;
  if (!(await keepsUnique(db, table, profileId, data))) return;
  const settled = await settleSleepNight(db, profileId, change, ctx);
  await ensureFoods(db, change);
  // Children first: their triggers mark the parent, which is then written `synced`.
  await replaceChildren(db, change);
  const row = {
    ...toRow(data),
    server_version: change.serverVersion,
    sync_state: 'synced',
    ...settled,
  };
  if (local) {
    const changes = Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'id'));
    await db.updateTable(table).set(changes).where('id', '=', data.id).execute();
  } else {
    await db
      .insertInto(table)
      .values(table === 'profiles' ? { ...row, avatar_path: null } : row)
      .execute();
  }
}

/** Parents before children, then oldest first; foreign keys are checked at commit. */
async function writeAll(
  trx: Transaction<LooseDatabase>,
  profileId: string,
  changes: SyncPulledChange[],
  force: boolean,
  ctx: WriteContext,
): Promise<void> {
  await sql`pragma defer_foreign_keys = on`.execute(trx);
  const sorted = [...changes].sort(
    (a, b) => ORDER.indexOf(a.table) - ORDER.indexOf(b.table) || a.serverVersion - b.serverVersion,
  );
  for (const change of sorted) await writeChange(trx, profileId, change, force, ctx);
}

export class KyselyLocalSyncStore implements LocalSyncStore {
  private readonly db: Db;

  constructor(
    db: Kysely<DatabaseSchema>,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {
    this.db = db as unknown as Db;
  }

  private context(): WriteContext {
    return { now: this.clock.nowIso(), newId: () => this.ids.next() };
  }

  async pending(profileId: string, limit: number): Promise<SyncPushChange[]> {
    const changes: SyncPushChange[] = [];
    for (const table of ORDER) {
      const room = limit - changes.length;
      if (room <= 0) break;
      const rows = await this.db
        .selectFrom(table)
        .selectAll()
        .where(ownerColumn(table), '=', profileId)
        .where('sync_state', '=', 'pending')
        .orderBy('id')
        .limit(room)
        .execute();
      const records = await recordsOf(this.db, table, rows);
      records.forEach((data, index) => {
        const baseVersion = rows[index]?.['server_version'] ?? null;
        // A row the API would refuse stays pending instead of blocking the others.
        const parsed = syncPushChangeSchema.safeParse({ table, baseVersion, data });
        if (parsed.success) changes.push(parsed.data);
      });
    }
    return changes;
  }

  async pendingCount(profileId: string): Promise<number> {
    let total = 0;
    for (const table of ORDER) {
      const row = await this.db
        .selectFrom(table)
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where(ownerColumn(table), '=', profileId)
        .where('sync_state', '=', 'pending')
        .executeTakeFirst();
      total += Number(row?.['count'] ?? 0);
    }
    return total;
  }

  async acknowledge(acks: SyncAck[]): Promise<void> {
    const ctx = this.context();
    await this.db.transaction().execute(async (trx) => {
      await sql`pragma defer_foreign_keys = on`.execute(trx);
      for (const { change, serverVersion, current } of acks) {
        const column = stampColumn(change.table);
        const local = await trx
          .selectFrom(change.table)
          .select(column)
          .where('id', '=', change.data.id)
          .executeTakeFirst();
        const unchanged = local?.[column] === sentStamp(change);
        if (current && unchanged) {
          await writeChange(trx, profileOf(change), current, true, ctx);
          continue;
        }
        // Edited again while it was on the way: stays pending, from the new version.
        await trx
          .updateTable(change.table)
          .set({
            server_version: serverVersion,
            sync_state: unchanged ? 'synced' : 'pending',
          })
          .where('id', '=', change.data.id)
          .execute();
      }
    });
  }

  async applyRemote(
    profileId: string,
    changes: SyncPulledChange[],
    notices: SyncNotice[],
    cursor: number,
  ): Promise<void> {
    const ctx = this.context();
    await this.db.transaction().execute(async (trx) => {
      await writeAll(trx, profileId, changes, false, ctx);
      for (const notice of notices) {
        await addNotice(trx, profileId, {
          id: notice.id,
          table: notice.table,
          recordId: notice.recordId,
          kind: notice.kind,
          at: notice.occurredAt,
        });
      }
      await trx
        .updateTable('sync_connections')
        .set({ pull_cursor: cursor })
        .where('profile_id', '=', profileId)
        .execute();
    });
  }

  async importProfile(
    connection: SyncConnection,
    changes: SyncPulledChange[],
    cursor: number,
  ): Promise<void> {
    const ctx = this.context();
    await this.db.transaction().execute(async (trx) => {
      await writeAll(trx, connection.profileId, changes, true, ctx);
      await trx
        .insertInto('sync_connections')
        .values({
          profile_id: connection.profileId,
          account_id: connection.accountId,
          account_name: connection.accountName,
          account_email: connection.accountEmail,
          household_id: connection.householdId,
          device_id: connection.deviceId,
          connected_at: connection.connectedAt,
          pull_cursor: cursor,
          last_synced_at: null,
          sync_error: null,
        })
        .execute();
    });
  }

  async hasProfile(profileId: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('profiles')
      .select('id')
      .where('id', '=', profileId)
      .executeTakeFirst();
    return row !== undefined;
  }

  async resetProfile(profileId: string): Promise<void> {
    for (const table of ORDER) {
      await this.db
        .updateTable(table)
        .set({ sync_state: 'pending', server_version: null })
        .where(ownerColumn(table), '=', profileId)
        .execute();
    }
  }

  async notices(profileId: string): Promise<AccountSyncNotice[]> {
    const rows = await this.db
      .selectFrom('sync_notices')
      .selectAll()
      .where('profile_id', '=', profileId)
      .where('dismissed_at', 'is', null)
      .orderBy('occurred_at', 'desc')
      .orderBy('id', 'desc')
      .limit(NOTICE_LIST_LIMIT)
      .execute();
    return rows.map((row) => ({
      id: String(row['id']),
      table: String(row['table_name']),
      kind: row['kind'] as SyncNoticeKind,
      recordDate: (row['record_date'] as string | null) ?? null,
      occurredAt: String(row['occurred_at']),
    }));
  }

  async noticeCount(profileId: string): Promise<number> {
    const row = await this.db
      .selectFrom('sync_notices')
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .where('profile_id', '=', profileId)
      .where('dismissed_at', 'is', null)
      .executeTakeFirst();
    return Number(row?.['count'] ?? 0);
  }

  async dismissNotice(profileId: string, noticeId: string): Promise<void> {
    await this.db
      .updateTable('sync_notices')
      .set({ dismissed_at: this.clock.nowIso() })
      .where('id', '=', noticeId)
      .where('profile_id', '=', profileId)
      .where('dismissed_at', 'is', null)
      .execute();
  }
}
