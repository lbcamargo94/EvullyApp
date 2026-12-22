import type { Kysely } from 'kysely';
import type { DatabaseSchema } from '../../../database/schema';
import type {
  SyncConnection,
  SyncConnectionRepository,
  SyncProgress,
} from '../ports/account-ports';

export class KyselySyncConnectionRepository implements SyncConnectionRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async find(profileId: string): Promise<(SyncConnection & SyncProgress) | null> {
    const row = await this.db
      .selectFrom('sync_connections')
      .selectAll()
      .where('profile_id', '=', profileId)
      .executeTakeFirst();
    if (!row) return null;
    return {
      profileId: row.profile_id,
      accountId: row.account_id,
      accountName: row.account_name,
      accountEmail: row.account_email,
      householdId: row.household_id,
      deviceId: row.device_id,
      connectedAt: row.connected_at,
      pullCursor: row.pull_cursor,
      lastSyncedAt: row.last_synced_at,
      syncError: row.sync_error,
    };
  }

  async listProfileIds(): Promise<string[]> {
    const rows = await this.db.selectFrom('sync_connections').select('profile_id').execute();
    return rows.map((row) => row.profile_id);
  }

  async deviceIdFor(accountId: string): Promise<string | null> {
    const row = await this.db
      .selectFrom('sync_connections')
      .select('device_id')
      .where('account_id', '=', accountId)
      .orderBy('connected_at')
      .executeTakeFirst();
    return row?.device_id ?? null;
  }

  async save(connection: SyncConnection): Promise<void> {
    const values = {
      account_id: connection.accountId,
      account_name: connection.accountName,
      account_email: connection.accountEmail,
      household_id: connection.householdId,
      device_id: connection.deviceId,
      connected_at: connection.connectedAt,
    };
    await this.db
      .insertInto('sync_connections')
      .values({
        profile_id: connection.profileId,
        pull_cursor: null,
        last_synced_at: null,
        sync_error: null,
        ...values,
      })
      .onConflict((oc) => oc.column('profile_id').doUpdateSet(values))
      .execute();
  }

  async remove(profileId: string): Promise<void> {
    await this.db.deleteFrom('sync_connections').where('profile_id', '=', profileId).execute();
  }

  async finished(profileId: string, at: string): Promise<void> {
    await this.db
      .updateTable('sync_connections')
      .set({ last_synced_at: at, sync_error: null })
      .where('profile_id', '=', profileId)
      .execute();
  }

  async failed(profileId: string, code: string): Promise<void> {
    await this.db
      .updateTable('sync_connections')
      .set({ sync_error: code })
      .where('profile_id', '=', profileId)
      .execute();
  }
}
