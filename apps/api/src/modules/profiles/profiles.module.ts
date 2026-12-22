import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { CLOCK, type Clock } from '../../common/ports';
import { DATABASE } from '../../database/database.module';
import type { Database } from '../../database/schema';
import { KyselyHouseholdRepository } from '../accounts/adapters/kysely-household-repository';
import {
  KyselyDeviceRepository,
  KyselyProfileRepository,
} from './adapters/kysely-profile-repository';
import { ProfilesController } from './adapters/profiles.controller';
import { ConnectProfile, ListProfiles, RegisterDevice } from './application/connect-profile';
import {
  DEVICE_REPOSITORY,
  PROFILE_REPOSITORY,
  type DeviceRepository,
  type ProfileRepository,
} from './ports/profile-repository';

/** Profiles and devices on the server (BACKEND.md §4.1, §7.2). */
@Module({
  controllers: [ProfilesController],
  providers: [
    {
      provide: PROFILE_REPOSITORY,
      useFactory: (db: Kysely<Database>) => new KyselyProfileRepository(db),
      inject: [DATABASE],
    },
    {
      provide: DEVICE_REPOSITORY,
      useFactory: (db: Kysely<Database>) => new KyselyDeviceRepository(db),
      inject: [DATABASE],
    },
    {
      provide: RegisterDevice,
      useFactory: (devices: DeviceRepository, clock: Clock) => new RegisterDevice(devices, clock),
      inject: [DEVICE_REPOSITORY, CLOCK],
    },
    {
      provide: ConnectProfile,
      useFactory: (profiles: ProfileRepository, db: Kysely<Database>, clock: Clock) =>
        new ConnectProfile(profiles, new KyselyHouseholdRepository(db), clock),
      inject: [PROFILE_REPOSITORY, DATABASE, CLOCK],
    },
    {
      provide: ListProfiles,
      useFactory: (profiles: ProfileRepository) => new ListProfiles(profiles),
      inject: [PROFILE_REPOSITORY],
    },
  ],
})
export class ProfilesModule {}
