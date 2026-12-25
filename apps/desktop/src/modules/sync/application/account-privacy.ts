import type {
  AccountDeleteInput,
  AccountDeletion,
  AccountDeletionState,
  AccountStatus,
  ExportResult,
} from '@evully/contracts';
import { LEGAL_VERSION, NotFoundError, ValidationError } from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { ExportFiles } from '../../exports/ports/export-ports';
import { availableGuard, GetAccountStatus, type AccountDeps } from './manage-account';

export interface AccountPrivacyDeps extends AccountDeps {
  /** The save dialog of the data export (README §14.3). */
  files: ExportFiles;
}

interface Session {
  accountId: string;
  token: string;
}

/** The session of a connected profile; signing in again is needed without one. */
async function sessionOf(deps: AccountDeps, profileId: string): Promise<Session> {
  availableGuard(deps);
  await new GetProfile(deps.profiles).execute({ id: profileId });
  const connection = await deps.connections.find(profileId);
  if (!connection) throw new NotFoundError('account.not_connected', 'Profile is not connected');
  const token = await deps.tokens.read(profileId);
  if (token === null) throw new ValidationError('account.session_expired', 'Sign in again');
  return { accountId: connection.accountId, token };
}

/**
 * Saves what the server keeps about the account as JSON, where the user
 * chooses (BACKEND.md §14). Null when the save dialog is cancelled.
 */
export class ExportAccountData {
  constructor(private readonly deps: AccountPrivacyDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<ExportResult> {
    const { token } = await sessionOf(this.deps, profileId);
    const data = await this.deps.api.exportAccount(token);
    const day = this.deps.clock.nowIso().slice(0, 10);
    const fileName = await this.deps.files.saveJson(
      `evully-conta-${day}.json`,
      JSON.stringify(data, null, 2),
    );
    return fileName === null ? null : { fileName };
  }
}

/** When the account of a connected profile will be deleted; null when not asked. */
export class GetAccountDeletion {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<AccountDeletionState> {
    const { token } = await sessionOf(this.deps, profileId);
    return { dueAt: (await this.deps.api.me(token)).deletionDueAt };
  }
}

/** E-mails the code that confirms the deletion. */
export class SendAccountDeletionCode {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<null> {
    const { token } = await sessionOf(this.deps, profileId);
    await this.deps.api.sendDeletionCode(token);
    return null;
  }
}

/**
 * Confirms the deletion with the e-mailed code (BACKEND.md §6). The server
 * ends every session of the account, so every profile of this computer
 * connected to it goes back to local only, with all its data kept here;
 * nothing local is deleted.
 */
export class DeleteAccount {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId, code }: AccountDeleteInput): Promise<AccountDeletion> {
    const { accountId, token } = await sessionOf(this.deps, profileId);
    const dueAt = await this.deps.api.confirmDeletion(token, code);
    const { connections, tokens, store } = this.deps;
    for (const id of await connections.listProfileIds()) {
      if ((await connections.find(id))?.accountId !== accountId) continue;
      await tokens.remove(id);
      await connections.remove(id);
      await store.resetProfile(id);
    }
    return { dueAt };
  }
}

/** Cancels the deletion during the grace period; the caller syncs again. */
export class CancelAccountDeletion {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<AccountStatus> {
    const { token } = await sessionOf(this.deps, profileId);
    await this.deps.api.cancelDeletion(token);
    return new GetAccountStatus(this.deps).execute({ profileId });
  }
}

/**
 * Accepts the terms of use and privacy policy in force on the account
 * (BACKEND.md §14); the sync is refused until then.
 */
export class AcceptTerms {
  constructor(private readonly deps: AccountDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<AccountStatus> {
    const { token } = await sessionOf(this.deps, profileId);
    await this.deps.api.acceptConsent(token, LEGAL_VERSION);
    return new GetAccountStatus(this.deps).execute({ profileId });
  }
}
