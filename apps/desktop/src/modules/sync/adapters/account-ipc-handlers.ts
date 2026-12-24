import type { IpcHandlers } from '../../../shared/ipc-channels';
import {
  ConnectAccount,
  DisconnectAccount,
  GetAccountStatus,
  RequestPasswordReset,
  ResetAccountPassword,
  SendAccountCode,
  SignUpAccount,
  VerifyAccountEmail,
  type AccountDeps,
} from '../application/manage-account';
import {
  DismissSyncNotice,
  DownloadProfile,
  ListAccountProfiles,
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
  | 'account:dismiss-notice';

/**
 * `sync` is the one instance main also runs on a timer, so a manual sync
 * joins one already running. A connection starts the first sync without
 * waiting for it; its errors go to `onError` (the log).
 */
export function accountIpcHandlers(
  deps: AccountDeps,
  sync: SyncProfile,
  onError: (error: unknown) => void,
): Pick<IpcHandlers, AccountChannels> {
  const status = (profileId: string) => new GetAccountStatus(deps).execute({ profileId });
  return {
    'account:available': async () => deps.available,
    'account:status': (input) => new GetAccountStatus(deps).execute(input),
    'account:sign-up': (input) => new SignUpAccount(deps).execute(input),
    'account:send-code': (input) => new SendAccountCode(deps).execute(input),
    'account:verify': (input) => new VerifyAccountEmail(deps).execute(input),
    'account:request-reset': (input) => new RequestPasswordReset(deps).execute(input),
    'account:reset-password': (input) => new ResetAccountPassword(deps).execute(input),
    'account:connect': async (input) => {
      const connected = await new ConnectAccount(deps).execute(input);
      sync.execute(input.profileId).catch(onError);
      return connected;
    },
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
  };
}
