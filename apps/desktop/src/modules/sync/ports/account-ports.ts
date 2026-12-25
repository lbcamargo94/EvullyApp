import type {
  AccountExport,
  AccountProfile,
  AccountSyncNotice,
  AccountResetPasswordInput,
  AccountSignUpInput,
  AccountVerifyInput,
  Me,
  RegisterDeviceInput,
  SyncNotice,
  SyncPulledChange,
  SyncPullResult,
  SyncPushChange,
  SyncPushInput,
  SyncPushResult,
} from '@evully/contracts';

/**
 * The Evully API as the desktop uses it (BACKEND.md §6, §7.2). Failures are
 * `DomainError`s with an `account.*` code; nothing here logs a password,
 * token or e-mail.
 */
export interface AccountApi {
  signUp(input: AccountSignUpInput): Promise<void>;
  /** Sends a new confirmation code. */
  sendVerificationCode(email: string): Promise<void>;
  verifyEmail(input: AccountVerifyInput): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(input: AccountResetPasswordInput): Promise<void>;
  /** Returns the session token (Bearer). */
  signIn(email: string, password: string): Promise<string>;
  /** Signs in with Google's ID token and its nonce; returns the session token. */
  signInWithGoogle(idToken: string, nonce: string): Promise<string>;
  me(token: string): Promise<Me>;
  registerDevice(token: string, deviceId: string, device: RegisterDeviceInput): Promise<void>;
  /** Returns when the server first connected the profile, ISO UTC. */
  connectProfile(token: string, profileId: string, householdId: string): Promise<string>;
  signOut(token: string): Promise<void>;
  /** The account's profiles, with their names once synced. */
  listProfiles(token: string): Promise<AccountProfile[]>;
  push(token: string, input: SyncPushInput, idempotencyKey: string): Promise<SyncPushResult>;
  pull(token: string, profileId: string, cursor: number): Promise<SyncPullResult>;
  /** Everything the server keeps about the account (BACKEND.md §14). */
  exportAccount(token: string): Promise<AccountExport>;
  /** E-mails the 6-digit code that confirms the deletion. */
  sendDeletionCode(token: string): Promise<void>;
  /** Schedules the deletion and ends every session; returns its due date, ISO UTC. */
  confirmDeletion(token: string, code: string): Promise<string>;
  cancelDeletion(token: string): Promise<void>;
  /** Accepts the terms of use and privacy policy of `version` (BACKEND.md §14). */
  acceptConsent(token: string, version: string): Promise<void>;
}

/**
 * Google sign-in in the system browser (BACKEND.md §6). Failures are
 * `account.google_*` codes; the ID token is never logged.
 */
export interface GoogleSignIn {
  /** A Google client is configured for this build. */
  available(): boolean;
  /** Resolves with Google's ID token and the nonce it must carry. */
  signIn(): Promise<{ idToken: string; nonce: string }>;
}

/** The session token of each connected profile, encrypted by Windows (SECURITY.md §4.3). */
export interface SessionTokenStore {
  available(): boolean;
  read(profileId: string): Promise<string | null>;
  save(profileId: string, token: string): Promise<void>;
  remove(profileId: string): Promise<void>;
}

/** A sent change and what the server answered for it. */
export interface SyncAck {
  change: SyncPushChange;
  serverVersion: number;
  /** The server's state when it refused the change (a deleted record). */
  current: SyncPulledChange | null;
}

/**
 * The synced rows of this computer (BACKEND.md §7.3). Rows changed by the
 * app are `pending`; sync writes `synced` rows with their server version.
 */
export interface LocalSyncStore {
  /** Pending records of the profile, parents first, at most `limit`. */
  pending(profileId: string, limit: number): Promise<SyncPushChange[]>;
  pendingCount(profileId: string): Promise<number>;
  /**
   * Records the server's answer. A row edited again since it was read keeps
   * `pending`, with the new base version; a refused one takes the server's state.
   */
  acknowledge(acks: SyncAck[]): Promise<void>;
  /**
   * Writes received changes, notices and the new cursor in one transaction.
   * Rows with local changes not sent yet are kept; they go up on the next
   * push. A food a record uses is created when missing, never changed.
   */
  applyRemote(
    profileId: string,
    changes: SyncPulledChange[],
    notices: SyncNotice[],
    cursor: number,
  ): Promise<void>;
  /** Creates a profile downloaded from the account, with its connection, in one transaction. */
  importProfile(
    connection: SyncConnection,
    changes: SyncPulledChange[],
    cursor: number,
  ): Promise<void>;
  /** Whether the id exists on this computer, deleted or not. */
  hasProfile(profileId: string): Promise<boolean>;
  /** After disconnecting: every row of the profile goes up again on the next connection. */
  resetProfile(profileId: string): Promise<void>;
  /** Notices not dismissed yet, newest first (BACKEND.md §7.4). */
  notices(profileId: string): Promise<AccountSyncNotice[]>;
  noticeCount(profileId: string): Promise<number>;
  dismissNotice(profileId: string, noticeId: string): Promise<void>;
}

export interface SyncConnection {
  profileId: string;
  accountId: string;
  accountName: string;
  accountEmail: string;
  householdId: string;
  deviceId: string;
  /** ISO 8601 UTC. */
  connectedAt: string;
}

/** How far a connected profile got (BACKEND.md §7.3). */
export interface SyncProgress {
  /** Last server version received; null before the first pull. */
  pullCursor: number | null;
  /** ISO 8601 UTC of the last sync that finished. */
  lastSyncedAt: string | null;
  /** Code of the last failed sync; null when it worked. */
  syncError: string | null;
}

export interface SyncConnectionRepository {
  find(profileId: string): Promise<(SyncConnection & SyncProgress) | null>;
  /** Profiles connected on this computer. */
  listProfileIds(): Promise<string[]>;
  /** The device id this installation already uses for an account, if any. */
  deviceIdFor(accountId: string): Promise<string | null>;
  save(connection: SyncConnection): Promise<void>;
  remove(profileId: string): Promise<void>;
  finished(profileId: string, at: string): Promise<void>;
  failed(profileId: string, code: string): Promise<void>;
}
