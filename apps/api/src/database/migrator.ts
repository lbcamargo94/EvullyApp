import type { Kysely } from 'kysely';
import type { Database } from './schema';
import { Migrator, type Migration, type MigrationProvider } from 'kysely/migration';
import * as m0001 from './migrations/0001_accounts';
import * as m0002 from './migrations/0002_profiles_devices';
import * as m0003 from './migrations/0003_sync';
import * as m0004 from './migrations/0004_sync_routine';
import * as m0005 from './migrations/0005_account_deletion';
import * as m0006 from './migrations/0006_consent_records';

// Migrations are imported statically, like the desktop's. Never edit a published
// migration; add a new one, expand/contract style (BACKEND.md §8).
const migrations: Record<string, Migration> = {
  '0001_accounts': m0001,
  '0002_profiles_devices': m0002,
  '0003_sync': m0003,
  '0004_sync_routine': m0004,
  '0005_account_deletion': m0005,
  '0006_consent_records': m0006,
};

const provider: MigrationProvider = { getMigrations: () => Promise.resolve(migrations) };

/** Applies pending migrations; returns the names applied in this run. */
export async function migrateToLatest(db: Kysely<Database>): Promise<string[]> {
  const migrator = new Migrator({ db, provider });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error('Migration failed');
  return (results ?? []).map((result) => result.migrationName);
}
