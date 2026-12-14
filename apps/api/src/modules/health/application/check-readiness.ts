import type { HealthReady } from '@evully/contracts';
import type { DatabaseProbe } from '../ports/database-probe';

/** Readiness: the API can serve requests only while the database answers. */
export class CheckReadiness {
  constructor(private readonly database: DatabaseProbe) {}

  async execute(): Promise<HealthReady> {
    const database = (await this.database.ping()) ? 'ok' : 'unavailable';
    return { status: database, checks: { database } };
  }
}
