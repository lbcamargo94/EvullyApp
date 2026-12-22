import { SYNC_INTERVAL_MINUTES } from '@evully/domain';
import log from 'electron-log/main';

/** Lets the window open before the first sync. */
const FIRST_RUN_MS = 10_000;

/**
 * Syncs the connected profiles shortly after start and every few minutes
 * while the app runs (BACKEND.md §7.3). Failures are logged by code only.
 */
export function startSyncScheduler(runAll: () => Promise<void>): () => void {
  const run = () => void runAll().catch((error: unknown) => log.error('sync failed', error));
  const first = setTimeout(run, FIRST_RUN_MS);
  const timer = setInterval(run, SYNC_INTERVAL_MINUTES * 60_000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
