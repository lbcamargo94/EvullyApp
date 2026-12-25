import type { ColumnType, Generated } from 'kysely';

type Timestamp = ColumnType<Date, Date | string, Date | string>;

/** Tables the API code queries directly (BACKEND.md §8). Better Auth owns the others. */
export interface UsersTable {
  id: string;
  name: string;
  email: string;
  email_verified: Generated<boolean>;
  created_at: ColumnType<Date, Date | string | undefined, Date | string>;
  /** Migration 0005: set while a deletion waits for its grace period (BACKEND.md §6). */
  deletion_requested_at: Timestamp | null;
  deletion_due_at: Timestamp | null;
  /** Migration 0006: the terms version the account accepted (BACKEND.md §14). */
  consent_version: string | null;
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

/** The synced profile data (migration 0003); its id is the profile's. Only the name is read here. */
export interface ProfileDetailsTable {
  id: string;
  profile_id: string;
  name: string;
  deleted_at: Timestamp | null;
}

export interface SyncConflictsTable {
  id: string;
  profile_id: string;
  table_name: string;
  record_id: string;
  device_id: string;
  kind: 'edit' | 'delete';
  /** JSON text on insert; parsed on read. */
  discarded: ColumnType<unknown, string, string>;
  created_at: Timestamp;
  /** bigint, read as text; null for conflicts recorded before migration 0004. */
  server_version: ColumnType<string | null, number, never>;
}

export interface SyncReceiptsTable {
  device_id: string;
  idempotency_key: string;
  profile_id: string;
  /** JSON text on insert; parsed on read. */
  response: ColumnType<unknown, string, string>;
  created_at: Timestamp;
}

/** The code that confirms an account deletion (migration 0005); only its hash is kept. */
export interface AccountDeletionCodesTable {
  user_id: string;
  code_hash: string;
  sent_at: Timestamp;
  expires_at: Timestamp;
  attempts: Generated<number>;
}

/** Accepted terms and privacy policy versions (migration 0006); never updated. */
export interface ConsentRecordsTable {
  id: string;
  user_id: string;
  document: 'terms' | 'privacy';
  version: string;
  accepted_at: Timestamp;
}

/** Better Auth's rate limits; also the per-account attempts (`account:` keys). */
export interface RateLimitsTable {
  id: string;
  key: string;
  count: number;
  /** Milliseconds since epoch; `bigint` comes back as a string. */
  last_request: ColumnType<string, number, number>;
}

/** Better Auth's sessions; only deleted here, when a deletion is confirmed. */
export interface SessionsTable {
  user_id: string;
}

/** Better Auth's codes; only the identifier is read, to delete an account's codes. */
export interface VerificationsTable {
  identifier: string;
}

export interface Database {
  users: UsersTable;
  households: HouseholdsTable;
  household_members: HouseholdMembersTable;
  profiles: ProfilesTable;
  devices: DevicesTable;
  profile_details: ProfileDetailsTable;
  sync_conflicts: SyncConflictsTable;
  sync_receipts: SyncReceiptsTable;
  account_deletion_codes: AccountDeletionCodesTable;
  consent_records: ConsentRecordsTable;
  rate_limits: RateLimitsTable;
  sessions: SessionsTable;
  verifications: VerificationsTable;
}
