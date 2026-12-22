import type {
  AccountConnectInput,
  AccountResetPasswordInput,
  AccountSignUpInput,
  AccountStatus,
  AccountVerifyInput,
} from '@evully/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEvullyClient } from '../../client-context';

const statusKey = (profileId: string) => ['account-status', profileId] as const;

/** The platform has accounts (desktop for now, README §29.3). */
function accountOf(client: ReturnType<typeof useEvullyClient>) {
  const account = client.account;
  if (!account) throw new Error('Accounts are not available on this platform');
  return account;
}

/**
 * The profile's account connection; `available` is false where the section
 * is hidden (installed app until there is a public server).
 */
export function useAccountStatus(profileId: string | null) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: statusKey(profileId ?? ''),
    queryFn: (): Promise<AccountStatus> =>
      client.account
        ? client.account.status(profileId ?? '')
        : Promise.resolve({ available: false, connection: null }),
    enabled: profileId !== null,
  });
}

function useStatusMutation<TInput>(
  profileId: string,
  run: (input: TInput) => Promise<AccountStatus>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (status) => queryClient.setQueryData(statusKey(profileId), status),
  });
}

/** Signs in and connects the profile; the password is sent once and never kept. */
export function useConnectAccount(profileId: string) {
  const client = useEvullyClient();
  return useStatusMutation(profileId, (input: Omit<AccountConnectInput, 'profileId'>) =>
    accountOf(client).connect({ ...input, profileId }),
  );
}

export function useDisconnectAccount(profileId: string) {
  const client = useEvullyClient();
  return useStatusMutation(profileId, () => accountOf(client).disconnect(profileId));
}

export function useSignUpAccount() {
  const client = useEvullyClient();
  return useMutation({
    mutationFn: (input: AccountSignUpInput) => accountOf(client).signUp(input),
  });
}

export function useSendAccountCode() {
  const client = useEvullyClient();
  return useMutation({ mutationFn: (email: string) => accountOf(client).sendCode(email) });
}

export function useVerifyAccountEmail() {
  const client = useEvullyClient();
  return useMutation({
    mutationFn: (input: AccountVerifyInput) => accountOf(client).verify(input),
  });
}

export function useRequestPasswordReset() {
  const client = useEvullyClient();
  return useMutation({ mutationFn: (email: string) => accountOf(client).requestReset(email) });
}

export function useResetAccountPassword() {
  const client = useEvullyClient();
  return useMutation({
    mutationFn: (input: AccountResetPasswordInput) => accountOf(client).resetPassword(input),
  });
}
