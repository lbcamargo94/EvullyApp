/** The code that confirms a deletion; only its hash is stored. */
export interface DeletionCodeRecord {
  codeHash: string;
  /** ISO 8601 UTC. */
  sentAt: string;
  /** ISO 8601 UTC. */
  expiresAt: string;
  attempts: number;
}

export interface AccountRecord {
  id: string;
  name: string;
  email: string;
  /** ISO 8601 UTC. */
  createdAt: string;
  /** ISO 8601 UTC; null when no deletion was asked. */
  deletionDueAt: string | null;
}

export interface ConsentEntry {
  id: string;
  document: 'terms' | 'privacy';
  version: string;
  /** ISO 8601 UTC. */
  acceptedAt: string;
}

/** Account deletion and export on the server (BACKEND.md §6, §14). */
export interface PrivacyRepository {
  account(userId: string): Promise<AccountRecord | null>;
  /** The account's accepted versions, oldest first. */
  consents(userId: string): Promise<ConsentEntry[]>;
  /**
   * Records the entries (a version already accepted is kept as it was) and
   * marks `version` as the account's, in one transaction.
   */
  acceptConsent(userId: string, version: string, entries: ConsentEntry[]): Promise<void>;
  findCode(userId: string): Promise<DeletionCodeRecord | null>;
  /** Replaces the account's code, with no attempts. */
  saveCode(userId: string, code: DeletionCodeRecord): Promise<void>;
  /** Counts a wrong try of the current code. */
  countAttempt(userId: string): Promise<void>;
  /** Dates the deletion, drops the code and ends every session, in one transaction. */
  schedule(userId: string, requestedAt: string, dueAt: string): Promise<void>;
  /** Clears the deletion; false when none was asked. */
  cancel(userId: string): Promise<boolean>;
  /** Accounts whose deletion is due at `now`, earliest first, at most `limit`. */
  due(now: string, limit: number): Promise<string[]>;
  /**
   * Deletes the account and everything it owns (profiles with their records,
   * households nobody else belongs to, sessions, devices, sign-in methods),
   * in one transaction, if its deletion is still due at `now`. Returns whether it did.
   */
  purge(userId: string, now: string): Promise<boolean>;
}

export const PRIVACY_REPOSITORY = Symbol('PrivacyRepository');
