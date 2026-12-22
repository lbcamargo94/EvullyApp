import type { ColumnType, Generated } from 'kysely';

type Timestamp = ColumnType<Date, Date | string, Date | string>;

/** Tables the API code queries directly (BACKEND.md §8). Better Auth owns the others. */
export interface UsersTable {
  id: string;
  name: string;
  email: string;
  email_verified: Generated<boolean>;
}

export interface HouseholdsTable {
  id: string;
  name: string;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp | null;
}

export interface HouseholdMembersTable {
  household_id: string;
  user_id: string;
  role: 'owner' | 'member';
  created_at: Timestamp;
}

export interface ProfilesTable {
  id: string;
  household_id: string;
  owner_user_id: string;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp | null;
}

export interface DevicesTable {
  id: string;
  user_id: string;
  platform: 'desktop' | 'web' | 'android' | 'ios';
  name: string;
  created_at: Timestamp;
  last_seen_at: Timestamp;
  revoked_at: Timestamp | null;
}

export interface Database {
  users: UsersTable;
  households: HouseholdsTable;
  household_members: HouseholdMembersTable;
  profiles: ProfilesTable;
  devices: DevicesTable;
}
