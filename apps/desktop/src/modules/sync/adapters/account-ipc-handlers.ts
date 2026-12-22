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

type AccountChannels =
  | 'account:status'
  | 'account:sign-up'
  | 'account:send-code'
  | 'account:verify'
  | 'account:request-reset'
  | 'account:reset-password'
  | 'account:connect'
  | 'account:disconnect';

export function accountIpcHandlers(deps: AccountDeps): Pick<IpcHandlers, AccountChannels> {
  return {
    'account:status': (input) => new GetAccountStatus(deps).execute(input),
    'account:sign-up': (input) => new SignUpAccount(deps).execute(input),
    'account:send-code': (input) => new SendAccountCode(deps).execute(input),
    'account:verify': (input) => new VerifyAccountEmail(deps).execute(input),
    'account:request-reset': (input) => new RequestPasswordReset(deps).execute(input),
    'account:reset-password': (input) => new ResetAccountPassword(deps).execute(input),
    'account:connect': (input) => new ConnectAccount(deps).execute(input),
    'account:disconnect': (input) => new DisconnectAccount(deps).execute(input),
  };
}
