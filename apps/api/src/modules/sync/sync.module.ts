import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { CLOCK, ID_GENERATOR, type Clock, type IdGenerator } from '../../common/ports';
import { DATABASE } from '../../database/database.module';
import type { Database } from '../../database/schema';
import {
  KyselyDeviceRepository,
  KyselyProfileRepository,
} from '../profiles/adapters/kysely-profile-repository';
import { KyselySyncStore } from './adapters/kysely-sync-store';
import { SyncController } from './adapters/sync.controller';
import { PullChanges, PushChanges, type SyncDeps } from './application/sync-profile';

const SYNC_DEPS = Symbol('SyncDeps');

/** Sync of the profile's data between devices (BACKEND.md §7). */
@Module({
  controllers: [SyncController],
  providers: [
    {
      provide: SYNC_DEPS,
      useFactory: (db: Kysely<Database>, clock: Clock, ids: IdGenerator): SyncDeps => ({
        store: new KyselySyncStore(db),
        profiles: new KyselyProfileRepository(db),
        devices: new KyselyDeviceRepository(db),
        clock,
        ids,
      }),
      inject: [DATABASE, CLOCK, ID_GENERATOR],
    },
    {
      provide: PushChanges,
      useFactory: (deps: SyncDeps) => new PushChanges(deps),
      inject: [SYNC_DEPS],
    },
    {
      provide: PullChanges,
      useFactory: (deps: SyncDeps) => new PullChanges(deps),
      inject: [SYNC_DEPS],
    },
  ],
})
export class SyncModule {}
