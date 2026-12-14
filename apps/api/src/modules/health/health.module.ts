import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { DATABASE } from '../../database/database.module';
import type { Database } from '../../database/schema';
import { HealthController } from './adapters/health.controller';
import { KyselyDatabaseProbe } from './adapters/kysely-database-probe';
import { CheckReadiness } from './application/check-readiness';
import { DATABASE_PROBE, type DatabaseProbe } from './ports/database-probe';

@Module({
  controllers: [HealthController],
  providers: [
    {
      provide: DATABASE_PROBE,
      useFactory: (db: Kysely<Database>) => new KyselyDatabaseProbe(db),
      inject: [DATABASE],
    },
    {
      provide: CheckReadiness,
      useFactory: (probe: DatabaseProbe) => new CheckReadiness(probe),
      inject: [DATABASE_PROBE],
    },
  ],
})
export class HealthModule {}
