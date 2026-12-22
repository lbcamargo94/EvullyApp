import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { openDatabase } from '../src/database/connection';
import { migrateToLatest } from '../src/database/migrator';
import { buildApp } from '../src/main/composition-root';
import { systemClock, uuidV7Generator } from '../src/modules/shared/system-adapters';
import {
  memoryAccount,
  noDialogs,
  noExportFiles,
  noImportFiles,
  noReminders,
  noTransferFiles,
  noUpdates,
} from '../tests/helpers';
import { seedClock, seedCoach, seedDemo, seedHealthFiles } from './demo-seed';

/**
 * `npm run seed`: adds the demo profile to the development database only
 * (%APPDATA%\Evully-dev, the folder `npm run dev` uses), never to the
 * installed app's data. Close the app before running it.
 */
test('seed the development database', { timeout: 600_000 }, async () => {
  const appData = process.env.APPDATA;
  if (!appData) throw new Error('APPDATA is not set: the seed only runs on Windows');
  const folder = join(appData, 'Evully-dev');
  mkdirSync(folder, { recursive: true });
  const db = openDatabase(join(folder, 'evully.db'));
  try {
    await migrateToLatest(db);
    const today = systemClock.today();
    const clock = seedClock(today);
    const { handlers } = buildApp({
      db,
      clock,
      ids: uuidV7Generator,
      appInfo: () => ({ version: '0.0.0-seed', environment: 'development' }),
      legal: () => Promise.resolve({ license: '', thirdPartyNotices: '' }),
      openLogs: () => Promise.resolve(null),
      backup: {
        defaultDirectory: join(folder, 'backups'),
        tempDirectory: join(folder, 'tmp'),
        pendingRestoreFile: join(folder, 'restore-pending.db'),
        dialogs: noDialogs,
        restart: { restart: () => undefined },
      },
      importFiles: noImportFiles,
      exportFiles: noExportFiles,
      transferFiles: noTransferFiles,
      healthFiles: seedHealthFiles,
      coach: seedCoach,
      reportFiles: seedCoach.reportFiles,
      updater: noUpdates,
      // The demo profile stays only on this computer (not connected).
      account: memoryAccount(false),
      logError: () => undefined,
      reminders: noReminders(),
    });
    const { days, weights, workouts, cardio, nights } = await seedDemo(handlers, clock, today);
    console.log(`Demo profile created in ${folder}:`, { days, weights, workouts, cardio, nights });
  } finally {
    await db.destroy();
  }
});
