import type { CoachSettings } from '@evully/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEvullyClient } from '../../client-context';

const settingsKey = (profileId: string) => ['coach-settings', profileId] as const;
const usageKey = (profileId: string) => ['coach-usage', profileId] as const;

/** Coach settings of the profile (README §21.5); off until the profile turns it on. */
export function useCoachSettings(profileId: string | null) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: settingsKey(profileId ?? ''),
    queryFn: () => client.coach.settings(profileId ?? ''),
    enabled: profileId !== null,
  });
}

function useSettingsMutation<TInput>(
  profileId: string,
  run: (input: TInput) => Promise<CoachSettings>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (settings) => queryClient.setQueryData(settingsKey(profileId), settings),
  });
}

export function useSetCoachEnabled(profileId: string) {
  const client = useEvullyClient();
  return useSettingsMutation(profileId, (enabled: boolean) =>
    client.coach.setEnabled(profileId, enabled),
  );
}

/** The key goes to main and is never read back. */
export function useSaveCoachKey(profileId: string) {
  const client = useEvullyClient();
  return useSettingsMutation(profileId, (apiKey: string) =>
    client.coach.saveKey(profileId, apiKey),
  );
}

export function useRemoveCoachKey(profileId: string) {
  const client = useEvullyClient();
  return useSettingsMutation(profileId, () => client.coach.removeKey(profileId));
}

export function useSetCoachModel(profileId: string) {
  const client = useEvullyClient();
  return useSettingsMutation(profileId, (model: string) => client.coach.setModel(profileId, model));
}

/** "Testar conexão": the result says why it failed; the usage log gains a row. */
export function useTestCoachConnection(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.coach.testConnection(profileId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: usageKey(profileId) }),
  });
}

export function useCoachUsage(profileId: string | null) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: usageKey(profileId ?? ''),
    queryFn: () => client.coach.usage(profileId ?? ''),
    enabled: profileId !== null,
  });
}
