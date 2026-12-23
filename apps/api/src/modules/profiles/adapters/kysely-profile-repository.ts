import type { Kysely } from 'kysely';
import type { Database } from '../../../database/schema';
import type {
  DeviceOwner,
  DeviceRegistration,
  DeviceRepository,
  NewServerProfile,
  ProfileRepository,
  ServerProfile,
  StoredDevice,
} from '../ports/profile-repository';

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

function profileOf(row: {
  id: string;
  household_id: string;
  owner_user_id: string;
  created_at: Date;
  deleted_at: Date | null;
  name: string | null;
}): ServerProfile {
  return {
    id: row.id,
    householdId: row.household_id,
    ownerUserId: row.owner_user_id,
    createdAt: iso(row.created_at),
    deletedAt: row.deleted_at === null ? null : iso(row.deleted_at),
    name: row.name,
  };
}

const PROFILE_COLUMNS = [
  'profiles.id',
  'profiles.household_id',
  'profiles.owner_user_id',
  'profiles.created_at',
  'profiles.deleted_at',
  'profile_details.name',
] as const;

export class KyselyProfileRepository implements ProfileRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async find(id: string): Promise<ServerProfile | null> {
    const row = await this.selectProfiles().where('profiles.id', '=', id).executeTakeFirst();
    return row ? profileOf(row) : null;
  }

  async create(profile: NewServerProfile): Promise<boolean> {
    const inserted = await this.db
      .insertInto('profiles')
      .values({
        id: profile.id,
        household_id: profile.householdId,
        owner_user_id: profile.ownerUserId,
        created_at: profile.now,
        updated_at: profile.now,
        deleted_at: null,
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .returning('id')
      .executeTakeFirst();
    return inserted !== undefined;
  }

  async listOwnedBy(userId: string): Promise<ServerProfile[]> {
    const rows = await this.selectProfiles()
      .where('profiles.owner_user_id', '=', userId)
      .where('profiles.deleted_at', 'is', null)
      .orderBy('profiles.created_at')
      .orderBy('profiles.id')
      .execute();
    return rows.map(profileOf);
  }

  private selectProfiles() {
    // The name is shown only while the synced profile is not deleted.
    return this.db
      .selectFrom('profiles')
      .leftJoin('profile_details', (join) =>
        join
          .onRef('profile_details.id', '=', 'profiles.id')
          .on('profile_details.deleted_at', 'is', null),
      )
      .select(PROFILE_COLUMNS);
  }
}

export class KyselyDeviceRepository implements DeviceRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async find(id: string): Promise<DeviceOwner | null> {
    const row = await this.db
      .selectFrom('devices')
      .select(['user_id', 'revoked_at'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row ? { userId: row.user_id, revoked: row.revoked_at !== null } : null;
  }

  async register(device: DeviceRegistration): Promise<StoredDevice | null> {
    // Updates only a device of the same account; another account's id returns nothing.
    const row = await this.db
      .insertInto('devices')
      .values({
        id: device.id,
        user_id: device.userId,
        platform: device.platform,
        name: device.name,
        created_at: device.now,
        last_seen_at: device.now,
        revoked_at: null,
      })
      .onConflict((oc) =>
        oc
          .column('id')
          .doUpdateSet((eb) => ({
            platform: eb.ref('excluded.platform'),
            name: eb.ref('excluded.name'),
            last_seen_at: eb.ref('excluded.last_seen_at'),
          }))
          .where('devices.user_id', '=', device.userId),
      )
      .returning(['id', 'platform', 'name', 'last_seen_at'])
      .executeTakeFirst();
    if (!row) return null;
    return {
      id: row.id,
      platform: row.platform,
      name: row.name,
      lastSeenAt: iso(row.last_seen_at),
    };
  }
}
