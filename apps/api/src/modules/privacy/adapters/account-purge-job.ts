import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import type { ApiConfig } from '../../../common/config';
import { API_CONFIG } from '../../../common/tokens';
import { PurgeDueAccounts } from '../application/purge-accounts';

export const ACCOUNT_PURGE_QUEUE = 'account-purge';

/** Every day at 03:00 in Brasília (BACKEND.md §10). */
export const ACCOUNT_PURGE_CRON = '0 3 * * *';

const logger = new Logger('Jobs');

/**
 * Schedules and runs the permanent deletion of accounts past their grace
 * period with pg-boss, in its own `pgboss` schema. A failed run is retried
 * by pg-boss; the log has counts only, never accounts.
 */
@Injectable()
export class AccountPurgeJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private boss: PgBoss | null = null;

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(PurgeDueAccounts) private readonly purge: PurgeDueAccounts,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.JOBS_ENABLED) return;
    this.boss = await startAccountPurge(this.config.DATABASE_URL, this.purge);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop({ graceful: true });
    this.boss = null;
  }
}

/** Starts pg-boss with the purge queue, its schedule and its worker. */
export async function startAccountPurge(
  databaseUrl: string,
  purge: PurgeDueAccounts,
  pollingIntervalSeconds = 2,
): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString: databaseUrl, schema: 'pgboss', max: 2 });
  boss.on('error', (error: Error) => logger.error(`pg-boss: ${error.name}`));
  await boss.start();
  await boss.createQueue(ACCOUNT_PURGE_QUEUE, { retryLimit: 3, retryDelay: 300 });
  await boss.schedule(ACCOUNT_PURGE_QUEUE, ACCOUNT_PURGE_CRON, null, {
    tz: 'America/Sao_Paulo',
  });
  await boss.work(ACCOUNT_PURGE_QUEUE, { pollingIntervalSeconds }, async () => {
    const purged = await purge.execute();
    if (purged > 0) logger.log(`Accounts deleted: ${purged}`);
  });
  return boss;
}
