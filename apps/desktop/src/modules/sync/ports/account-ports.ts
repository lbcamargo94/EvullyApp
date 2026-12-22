import type {
  AccountResetPasswordInput,
  AccountSignUpInput,
  AccountVerifyInput,
  Me,
  RegisterDeviceInput,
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
  me(token: string): Promise<Me>;
  registerDevice(token: string, deviceId: string, device: RegisterDeviceInput): Promise<void>;
  /** Returns when the server first connected the profile, ISO UTC. */
  connectProfile(token: string, profileId: string, householdId: string): Promise<string>;
  signOut(token: string): Promise<void>;
}

/** The session token of each connected profile, encrypted by Windows (SECURITY.md §4.3). */
export interface SessionTokenStore {
  available(): boolean;
  read(profileId: string): Promise<string | null>;
  save(profileId: string, token: string): Promise<void>;
  remove(profileId: string): Promise<void>;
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

export interface SyncConnectionRepository {
  find(profileId: string): Promise<SyncConnection | null>;
  /** The device id this installation already uses for an account, if any. */
  deviceIdFor(accountId: string): Promise<string | null>;
  save(connection: SyncConnection): Promise<void>;
  remove(profileId: string): Promise<void>;
}
