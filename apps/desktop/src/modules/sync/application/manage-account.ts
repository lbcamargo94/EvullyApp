import type {
  AccountConnectInput,
  AccountEmailInput,
  AccountResetPasswordInput,
  AccountSignUpInput,
  AccountStatus,
  AccountVerifyInput,
} from '@evully/contracts';
import { ConflictError, DESKTOP_DEVICE_NAME, ValidationError } from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { ProfileRepository } from '../../profiles/ports/profile-repository';
import type { Clock, IdGenerator } from '../../shared/ports';
import type {
  AccountApi,
  GoogleSignIn,
  LocalSyncStore,
  SessionTokenStore,
  SyncConnection,
  SyncConnectionRepository,
} from '../ports/account-ports';

export interface AccountDeps {
  /** Only in development with `EVULLY_API_URL` until there is a public server (README §29.3). */
  available: boolean;
  api: AccountApi;
  /** Google sign-in, when a client is configured (BACKEND.md §6). */
  google: GoogleSignIn;
  tokens: SessionTokenStore;
  connections: SyncConnectionRepository;
  profiles: ProfileRepository;
  store: LocalSyncStore;
  ids: IdGenerator;
  clock: Clock;
}

export function availableGuard(deps: AccountDeps): void {
  if (!deps.available) {
    throw new ValidationError('account.unavailable', 'Accounts are not available in this build');
  }
}

async function statusOf(deps: AccountDeps, profileId: string): Promise<AccountStatus> {
  const connection = await deps.connections.find(profileId);
  if (!connection) return { available: true, connection: null };
  return {
    available: true,
    connection: {
      accountName: connection.accountName,
      accountEmail: connection.accountEmail,
      connectedAt: connection.connectedAt,
      needsSignIn: (await deps.tokens.read(profileId)) === null,
      lastSyncedAt: connection.lastSyncedAt,
      pendingChanges: await deps.store.pendingCount(profileId),
      syncError: connection.syncError,
      notices: await deps.store.noticeCount(profileId),
    },
  };
}

/** Opens Google in the browser and signs in to the API with its ID token. */
export async function signInWithGoogle(deps: AccountDeps): Promise<string> {
  availableGuard(deps);
  if (!deps.google.available()) {
    throw new ValidationError('account.google_unavailable', 'Google sign-in is off in this build');
  }
  const { idToken, nonce } = await deps.google.signIn();
  return deps.api.signInWithGoogle(idToken, nonce);
}

/** Ends a session on the server without failing the caller (offline, expired). */
export async function signOutQuietly(api: AccountApi, token: string): Promise<void> {
  try {
    await api.signOut(token);
  } catch {
    // The local token is removed anyway; the session expires on the server.
  }
}

export class GetAccountStatus {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<AccountStatus> {
    if (!this.deps.available) return { available: false, connection: null };
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    return statusOf(this.deps, profileId);
  }
}

/** Creates the account; a 6-digit code arrives by e-mail (BACKEND.md §6). */
export class SignUpAccount {
  constructor(private readonly deps: AccountDeps) {}

  async execute(input: AccountSignUpInput): Promise<null> {
    availableGuard(this.deps);
    await this.deps.api.signUp(input);
    return null;
  }
}

export class SendAccountCode {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ email }: AccountEmailInput): Promise<null> {
    availableGuard(this.deps);
    await this.deps.api.sendVerificationCode(email);
    return null;
  }
}

export class VerifyAccountEmail {
  constructor(private readonly deps: AccountDeps) {}

  async execute(input: AccountVerifyInput): Promise<null> {
    availableGuard(this.deps);
    await this.deps.api.verifyEmail(input);
    return null;
  }
}

export class RequestPasswordReset {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ email }: AccountEmailInput): Promise<null> {
    availableGuard(this.deps);
    await this.deps.api.requestPasswordReset(email);
    return null;
  }
}

export class ResetAccountPassword {
  constructor(private readonly deps: AccountDeps) {}

  async execute(input: AccountResetPasswordInput): Promise<null> {
    availableGuard(this.deps);
    await this.deps.api.resetPassword(input);
    return null;
  }
}

/** Signs in with e-mail and password and connects the profile (`ConnectProfile`). */
export class ConnectAccount {
  constructor(private readonly deps: AccountDeps) {}

  execute({ profileId, email, password }: AccountConnectInput): Promise<AccountStatus> {
    return new ConnectProfile(this.deps).execute(profileId, () =>
      this.deps.api.signIn(email, password),
    );
  }
}

/** Signs in with Google in the browser and connects the profile (`ConnectProfile`). */
export class ConnectAccountWithGoogle {
  constructor(private readonly deps: AccountDeps) {}

  execute({ profileId }: { profileId: string }): Promise<AccountStatus> {
    return new ConnectProfile(this.deps).execute(profileId, () => signInWithGoogle(this.deps));
  }
}

/**
 * Connects the profile to the account after `signIn` (BACKEND.md §7.2): the
 * installation is registered as a device, the profile joins the account's
 * first household, and the token is saved encrypted. A profile already
 * connected can only sign in again with the same account. Any failure after
 * the sign-in ends that session.
 */
class ConnectProfile {
  constructor(private readonly deps: AccountDeps) {}

  async execute(profileId: string, signIn: () => Promise<string>): Promise<AccountStatus> {
    const { api, tokens, connections } = this.deps;
    availableGuard(this.deps);
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    if (!tokens.available()) {
      throw new ValidationError('account.encryption_unavailable', 'The token cannot be protected');
    }
    const existing = await connections.find(profileId);
    const previousToken = await tokens.read(profileId);
    const token = await signIn();
    try {
      await connections.save(await this.connect(profileId, token, existing));
      await tokens.save(profileId, token);
    } catch (error) {
      await signOutQuietly(api, token);
      throw error;
    }
    if (previousToken !== null && previousToken !== token) await signOutQuietly(api, previousToken);
    return statusOf(this.deps, profileId);
  }

  private async connect(
    profileId: string,
    token: string,
    existing: SyncConnection | null,
  ): Promise<SyncConnection> {
    const { api, connections, ids } = this.deps;
    const me = await api.me(token);
    if (existing && existing.accountId !== me.id) {
      throw new ConflictError('account.other_account', 'Profile is connected to another account');
    }
    const householdId = existing?.householdId ?? me.households[0]?.id;
    if (!householdId) throw new ValidationError('account.no_household', 'Account has no household');
    const deviceId = existing?.deviceId ?? (await connections.deviceIdFor(me.id)) ?? ids.next();
    await api.registerDevice(token, deviceId, { platform: 'desktop', name: DESKTOP_DEVICE_NAME });
    const connectedAt = await api.connectProfile(token, profileId, householdId);
    return {
      profileId,
      accountId: me.id,
      accountName: me.name,
      accountEmail: me.email,
      householdId,
      deviceId,
      connectedAt,
    };
  }
}

/**
 * Disconnects the profile on this computer: ends the session, removes the
 * token and the connection. Nothing is deleted on the server or locally;
 * every record is sent again if the profile connects again.
 */
export class DisconnectAccount {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<AccountStatus> {
    availableGuard(this.deps);
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    const token = await this.deps.tokens.read(profileId);
    if (token !== null) await signOutQuietly(this.deps.api, token);
    await this.deps.tokens.remove(profileId);
    await this.deps.connections.remove(profileId);
    await this.deps.store.resetProfile(profileId);
    return statusOf(this.deps, profileId);
  }
}
