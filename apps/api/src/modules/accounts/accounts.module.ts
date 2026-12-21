import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { CLOCK, ID_GENERATOR, type Clock, type IdGenerator } from '../../common/ports';
import { DATABASE } from '../../database/database.module';
import type { Database } from '../../database/schema';
import { AccountsController } from './adapters/accounts.controller';
import { KyselyHouseholdRepository } from './adapters/kysely-household-repository';
import { EnsureHousehold } from './application/ensure-household';
import { GetMe } from './application/get-me';
import { HOUSEHOLD_REPOSITORY, type HouseholdRepository } from './ports/household-repository';

@Module({
  controllers: [AccountsController],
  providers: [
    {
      provide: HOUSEHOLD_REPOSITORY,
      useFactory: (db: Kysely<Database>) => new KyselyHouseholdRepository(db),
      inject: [DATABASE],
    },
    {
      provide: EnsureHousehold,
      useFactory: (repo: HouseholdRepository, clock: Clock, ids: IdGenerator) =>
        new EnsureHousehold(repo, clock, ids),
      inject: [HOUSEHOLD_REPOSITORY, CLOCK, ID_GENERATOR],
    },
    {
      provide: GetMe,
      useFactory: (repo: HouseholdRepository, ensure: EnsureHousehold) => new GetMe(repo, ensure),
      inject: [HOUSEHOLD_REPOSITORY, EnsureHousehold],
    },
  ],
  exports: [EnsureHousehold],
})
export class AccountsModule {}
