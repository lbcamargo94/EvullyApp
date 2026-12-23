import type {
  SyncPulledChange,
  SyncPullResult,
  SyncPushResult,
  SyncRecord,
  SyncRecordTable,
} from '@evully/contracts';

/** Where a record stands on the server before a change arrives. */
export interface StoredRecord {
  profileId: string;
  serverVersion: number;
  deleted: boolean;
}

export interface SyncConflictEntry {
  id: string;
  profileId: string;
  table: SyncRecordTable;
  recordId: string;
  deviceId: string;
  kind: 'edit' | 'delete';
  /** The version that lost: the server's, or the incoming one. */
  discarded: unknown;
  /** ISO 8601 UTC. */
  now: string;
}

export interface SyncReceipt {
  deviceId: string;
  idempotencyKey: string;
  profileId: string;
  response: SyncPushResult;
  /** ISO 8601 UTC. */
  now: string;
}

/** Work inside one push transaction (BACKEND.md §7.3). */
export interface SyncTransaction {
  receipt(deviceId: string, idempotencyKey: string): Promise<SyncPushResult | null>;
  saveReceipt(receipt: SyncReceipt): Promise<void>;
  current(table: SyncRecordTable, id: string): Promise<StoredRecord | null>;
  /** Writes the record with the next server version, which it returns. */
  write(
    table: SyncRecordTable,
    profileId: string,
    data: SyncRecord,
    deviceId: string,
  ): Promise<number>;
  read(table: SyncRecordTable, id: string): Promise<SyncPulledChange>;
  recordConflict(conflict: SyncConflictEntry): Promise<void>;
}

export interface SyncStore {
  /**
   * Runs `work` in a transaction that holds the profile's lock, so the pushes
   * of one profile commit in version order and a pull never skips one.
   * A reference to a record of another profile is a `sync.invalid_reference`.
   */
  inProfileTransaction<T>(profileId: string, work: (tx: SyncTransaction) => Promise<T>): Promise<T>;
  /** Changes after `cursor`, oldest first, at most `limit`. */
  changesSince(profileId: string, cursor: number, limit: number): Promise<SyncPullResult>;
}

export const SYNC_STORE = Symbol('SyncStore');
