import type {
  AccountConnectInput,
  AccountDeleteInput,
  AccountDownloadInput,
  AccountSignInInput,
  AccountResetPasswordInput,
  AccountSignUpInput,
  AccountStatus,
  AccountSyncNotice,
  AccountVerifyInput,
} from '@evully/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useEvullyClient } from '../../client-context';

const statusKey = (profileId: string) => ['account-status', profileId] as const;

/** Main syncs every few minutes (BACKEND.md §7.3); the status follows it. */
const STATUS_REFRESH_MS = 60_000;

/** The platform has accounts (desktop for now, README §29.3). */
function accountOf(client: ReturnType<typeof useEvullyClient>) {
  const account = client.account;
  if (!account) throw new Error('Accounts are not available on this platform');
  return account;
}

/**
 * The profile's account connection; `available` is false where the section
 * is hidden (installed app until there is a public server). While connected
 * it refreshes, and a finished sync reloads the screens, which may show data
 * that came from another device.
 */
export function useAccountStatus(profileId: string | null) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: statusKey(profileId ?? ''),
    queryFn: (): Promise<AccountStatus> =>
      client.account
        ? client.account.status(profileId ?? '')
        : Promise.resolve({ available: false, connection: null }),
    enabled: profileId !== null,
    refetchInterval: (q) => (q.state.data?.connection ? STATUS_REFRESH_MS : false),
  });
  const lastSyncedAt = query.data?.connection?.lastSyncedAt ?? null;
  const seen = useRef(lastSyncedAt);
  useEffect(() => {
    if (seen.current === lastSyncedAt) return;
    const first = seen.current === null;
    seen.current = lastSyncedAt;
    if (!first) void queryClient.invalidateQueries();
  }, [lastSyncedAt, queryClient]);
  return query;
}

/** Whether this build has accounts, before any profile is chosen. */
export function useAccountsAvailable(): boolean {
  const client = useEvullyClient();
  const { data } = useQuery({
    queryKey: ['account-available'],
    queryFn: () => client.account?.available() ?? Promise.resolve(false),
    staleTime: Infinity,
  });
  return data === true;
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

/** Whether "Entrar com Google" is offered in this build. */
export function useGoogleAvailable(): boolean {
  const client = useEvullyClient();
  const { data } = useQuery({
    queryKey: ['account-google-available'],
    queryFn: () => client.account?.googleAvailable() ?? Promise.resolve(false),
    staleTime: Infinity,
  });
  return data === true;
}

/** Signs in with Google in the browser and connects the profile. */
export function useConnectGoogle(profileId: string) {
  const client = useEvullyClient();
  return useStatusMutation(profileId, () => accountOf(client).connectGoogle(profileId));
}

const deletionKey = (profileId: string) => ['account-deletion', profileId] as const;

/** When the account will be deleted (BACKEND.md §6); asked only while sync says it waits. */
export function useAccountDeletion(profileId: string, enabled: boolean) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: deletionKey(profileId),
    queryFn: () => accountOf(client).deletion(profileId),
    enabled,
  });
}

/** Saves the account's server data as JSON (BACKEND.md §14); null when cancelled. */
export function useExportAccount(profileId: string) {
  const client = useEvullyClient();
  return useMutation({ mutationFn: () => accountOf(client).exportData(profileId) });
}

export function useSendDeletionCode(profileId: string) {
  const client = useEvullyClient();
  return useMutation({ mutationFn: () => accountOf(client).sendDeletionCode(profileId) });
}

/** Confirms the deletion; the account's profiles here go back to local only. */
export function useDeleteAccount(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: AccountDeleteInput['code']) =>
      accountOf(client).deleteAccount({ profileId, code }),
    // Every profile of the account on this computer was disconnected.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-status'] }),
  });
}

/** Cancels the deletion; sync runs again. */
export function useCancelDeletion(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => accountOf(client).cancelDeletion(profileId),
    onSuccess: (status) => {
      queryClient.setQueryData(statusKey(profileId), status);
      queryClient.removeQueries({ queryKey: deletionKey(profileId) });
    },
  });
}

/** Terms of use and privacy policy in force (BACKEND.md §14). */
export function useAcceptTerms(profileId: string) {
  const client = useEvullyClient();
  return useStatusMutation(profileId, () => accountOf(client).acceptTerms(profileId));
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

/** Syncs now; whatever came from the other devices shows up on every screen. */
export function useSyncAccount(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => accountOf(client).sync(profileId),
    onSuccess: async (status) => {
      queryClient.setQueryData(statusKey(profileId), status);
      await queryClient.invalidateQueries();
    },
  });
}

/** Signs in and lists the account's profiles that are not on this computer. */
export function useAccountProfiles() {
  const client = useEvullyClient();
  return useMutation({
    mutationFn: (input: AccountSignInInput) => accountOf(client).listRemote(input),
  });
}

/** Signs in with Google and lists the account's profiles not on this computer. */
export function useAccountProfilesWithGoogle() {
  const client = useEvullyClient();
  return useMutation({ mutationFn: () => accountOf(client).listRemoteGoogle() });
}

/** Downloads with the Google session of the listing; the profile list then shows it. */
export function useDownloadProfileWithGoogle() {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileId: string) => accountOf(client).downloadGoogle(profileId),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** Downloads a profile of the account; the profile list then shows it. */
export function useDownloadProfile() {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountDownloadInput) => accountOf(client).download(input),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/**
 * Sync notices of the profile (BACKEND.md §7.4); `count` is the status's, so
 * the list reloads when a sync brings new ones.
 */
export function useSyncNotices(profileId: string, count: number) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: ['account-notices', profileId, count],
    queryFn: (): Promise<AccountSyncNotice[]> => accountOf(client).notices(profileId),
    enabled: count > 0,
  });
}

/** "Entendi": hides the notice on this computer. */
export function useDismissSyncNotice(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (noticeId: string) => accountOf(client).dismissNotice({ profileId, noticeId }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: statusKey(profileId) }),
        queryClient.invalidateQueries({ queryKey: ['account-notices', profileId] }),
      ]),
  });
}
