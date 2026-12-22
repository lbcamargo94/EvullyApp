import {
  syncPushChangeSchema,
  type SyncPulledChange,
  type SyncPushChange,
  type SyncRecordTable,
} from '@evully/contracts';
import { SYNC_RECORD_TABLES_BODY } from '@evully/domain';
import { sql, type Kysely, type Transaction } from 'kysely';
import type { DatabaseSchema } from '../../../database/schema';
import type { LocalSyncStore, SyncAck, SyncConnection } from '../ports/account-ports';

// Synced tables are reached by name (BACKEND.md §7.3); each record is the
// camelCase copy of its row. Pending rows come from the triggers of migration
// 0033; rows written here say `synced` themselves, so the triggers skip them.
type Row = Record<string, unknown>;
type LooseDatabase = Record<string, Row>;
type Db = Kysely<LooseDatabase>;

/** Bookkeeping and the avatar file stay on this computer. */
const LOCAL_COLUMNS = new Set(['server_version', 'sync_state', 'avatar_path', 'measurement_id']);
const CHILD_FIELDS = new Set(['tagIds', 'values']);
const ORDER: readonly SyncRecordTable[] = SYNC_RECORD_TABLES_BODY;

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const ownerColumn = (table: SyncRecordTable) => (table === 'profiles' ? 'id' : 'profile_id');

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

/** Records of the rows, a weight with its tag ids and a session with its values. */
async function recordsOf(db: Db, table: SyncRecordTable, rows: Row[]): Promise<Row[]> {
  const ids = rows.map((row) => String(row['id']));
  const children = new Map<string, unknown[]>(ids.map((id) => [id, []]));
  if (ids.length && table === 'body_weights') {
    const links = await db
      .selectFrom('body_weight_tags')
      .select(['body_weight_id', 'tag_id'])
      .where('body_weight_id', 'in', ids)
      .orderBy('tag_id')
      .execute();
    for (const link of links) children.get(String(link['body_weight_id']))?.push(link['tag_id']);
  }
  if (ids.length && table === 'body_measurements') {
    const values = await db
      .selectFrom('body_measurement_values')
      .selectAll()
      .where('measurement_id', 'in', ids)
      .orderBy('id')
      .execute();
    for (const value of values) {
      children.get(String(value['measurement_id']))?.push(toRecord(value));
    }
  }
  return rows.map((row) => {
    const record = toRecord(row);
    const kids = children.get(String(row['id'])) ?? [];
    if (table === 'body_weights') record['tagIds'] = kids;
    if (table === 'body_measurements') record['values'] = kids;
    return record;
  });
}

/** Two devices may add the same measurement type: the oldest id (UUID v7) stays everywhere. */
async function keepsMeasurementType(db: Db, profileId: string, data: Row): Promise<boolean> {
  const other = await db
    .selectFrom('profile_measurement_types')
    .select('id')
    .where('profile_id', '=', profileId)
    .where('measurement_type_id', '=', data['measurementTypeId'] as string)
    .where('id', '!=', data['id'] as string)
    .executeTakeFirst();
  if (!other) return true;
  if (String(data['id']) > String(other['id'])) return false;
  await db
    .deleteFrom('profile_measurement_types')
    .where('id', '=', other['id'] as string)
    .execute();
  return true;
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
  }
  if (change.table === 'body_measurements') {
    const { id, values } = change.data;
    await db.deleteFrom('body_measurement_values').where('measurement_id', '=', id).execute();
    if (values.length) {
      await db
        .insertInto('body_measurement_values')
        .values(values.map((value) => ({ ...toRow(value), measurement_id: id })))
        .execute();
    }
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
  if (table === 'profile_measurement_types' && !(await keepsMeasurementType(db, profileId, data))) {
    return;
  }
  // Children first: their triggers mark the parent, which is then written `synced`.
  await replaceChildren(db, change);
  const row = { ...toRow(data), server_version: change.serverVersion, sync_state: 'synced' };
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
): Promise<void> {
  await sql`pragma defer_foreign_keys = on`.execute(trx);
  const sorted = [...changes].sort(
    (a, b) => ORDER.indexOf(a.table) - ORDER.indexOf(b.table) || a.serverVersion - b.serverVersion,
  );
  for (const change of sorted) await writeChange(trx, profileId, change, force);
}

export class KyselyLocalSyncStore implements LocalSyncStore {
  private readonly db: Db;

  constructor(db: Kysely<DatabaseSchema>) {
    this.db = db as unknown as Db;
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
    await this.db.transaction().execute(async (trx) => {
      await sql`pragma defer_foreign_keys = on`.execute(trx);
      for (const { change, serverVersion, current } of acks) {
        const sent = change.data.updatedAt;
        const local = await trx
          .selectFrom(change.table)
          .select('updated_at')
          .where('id', '=', change.data.id)
          .executeTakeFirst();
        const unchanged = local?.['updated_at'] === sent;
        if (current && unchanged) {
          await writeChange(trx, profileOf(change), current, true);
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

  async applyRemote(profileId: string, changes: SyncPulledChange[], cursor: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await writeAll(trx, profileId, changes, false);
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
    await this.db.transaction().execute(async (trx) => {
      await writeAll(trx, connection.profileId, changes, true);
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
}
