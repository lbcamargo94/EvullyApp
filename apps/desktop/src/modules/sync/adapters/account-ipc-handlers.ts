import type { IpcHandlers } from '../../../shared/ipc-channels';
import {
  ConnectAccount,
  ConnectAccountWithGoogle,
  DisconnectAccount,
  GetAccountStatus,
  RequestPasswordReset,
  ResetAccountPassword,
  SendAccountCode,
  SignUpAccount,
  VerifyAccountEmail,
} from '../application/manage-account';
import {
  AcceptTerms,
  CancelAccountDeletion,
  DeleteAccount,
  ExportAccountData,
  GetAccountDeletion,
  SendAccountDeletionCode,
  type AccountPrivacyDeps,
} from '../application/account-privacy';
import {
  DismissSyncNotice,
  DownloadProfile,
  DownloadProfileWithGoogle,
  HeldGoogleSession,
  ListAccountProfiles,
  ListAccountProfilesWithGoogle,
  ListSyncNotices,
  type SyncProfile,
} from '../application/sync-profile';

type AccountChannels =
  | 'account:available'
  | 'account:status'
  | 'account:sign-up'
  | 'account:send-code'
  | 'account:verify'
  | 'account:request-reset'
  | 'account:reset-password'
  | 'account:connect'
  | 'account:disconnect'
  | 'account:sync'
  | 'account:list-remote'
  | 'account:download'
  | 'account:notices'
  | 'account:dismiss-notice'
  | 'account:google-available'
  | 'account:connect-google'
  | 'account:list-remote-google'
  | 'account:download-google'
  | 'account:export'
  | 'account:deletion'
  | 'account:deletion-code'
  | 'account:delete'
  | 'account:cancel-deletion'
  | 'account:accept-terms';

/**
 * `sync` is the one instance main also runs on a timer, so a manual sync
 * joins one already running. A connection starts the first sync without
 * waiting for it; its errors go to `onError` (the log).
 */
export function accountIpcHandlers(
  deps: AccountPrivacyDeps,
  sync: SyncProfile,
  onError: (error: unknown) => void,
): Pick<IpcHandlers, AccountChannels> {
  const status = (profileId: string) => new GetAccountStatus(deps).execute({ profileId });
  const held = new HeldGoogleSession(deps);
  const connected = (profileId: string, result: Promise<Awaited<ReturnType<typeof status>>>) =>
    result.then((value) => {
      sync.execute(profileId).catch(onError);
      return value;
    });
  return {
    'account:available': async () => deps.available,
    'account:status': (input) => new GetAccountStatus(deps).execute(input),
    'account:sign-up': (input) => new SignUpAccount(deps).execute(input),
    'account:send-code': (input) => new SendAccountCode(deps).execute(input),
    'account:verify': (input) => new VerifyAccountEmail(deps).execute(input),
    'account:request-reset': (input) => new RequestPasswordReset(deps).execute(input),
    'account:reset-password': (input) => new ResetAccountPassword(deps).execute(input),
    'account:connect': (input) =>
      connected(input.profileId, new ConnectAccount(deps).execute(input)),
    'account:disconnect': (input) => new DisconnectAccount(deps).execute(input),
    'account:sync': async ({ profileId }) => {
      await sync.execute(profileId);
      return status(profileId);
    },
    'account:list-remote': (input) => new ListAccountProfiles(deps).execute(input),
    'account:download': (input) => new DownloadProfile(deps).execute(input),
    'account:notices': (input) => new ListSyncNotices(deps).execute(input),
    'account:dismiss-notice': async (input) => {
      await new DismissSyncNotice(deps).execute(input);
      return null;
    },
    'account:google-available': async () => deps.available && deps.google.available(),
    'account:connect-google': (input) =>
      connected(input.profileId, new ConnectAccountWithGoogle(deps).execute(input)),
    'account:list-remote-google': () => new ListAccountProfilesWithGoogle(deps, held).execute(),
    'account:download-google': (input) => new DownloadProfileWithGoogle(deps, held).execute(input),
    'account:export': (input) => new ExportAccountData(deps).execute(input),
    'account:deletion': (input) => new GetAccountDeletion(deps).execute(input),
    'account:deletion-code': (input) => new SendAccountDeletionCode(deps).execute(input),
    'account:delete': (input) => new DeleteAccount(deps).execute(input),
    // Sync was refused while the deletion waited; it runs again now.
    'account:cancel-deletion': (input) =>
      connected(input.profileId, new CancelAccountDeletion(deps).execute(input)),
    // Sync was refused until the terms were accepted; it runs now.
    'account:accept-terms': (input) =>
      connected(input.profileId, new AcceptTerms(deps).execute(input)),
  };
}
