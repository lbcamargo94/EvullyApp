import type {
  DecideCoachProposalInput,
  DecideCoachWorkoutProposalInput,
  RequestCoachProposalInput,
  RequestCoachWorkoutProposalInput,
  CoachSendResult,
  CoachSettings,
  RequestCoachCheckInInput,
  AskCoachQuestionInput,
  RequestCoachSummaryInput,
  SendCoachMessageInput,
} from '@evully/contracts';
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

const conversationsKey = (profileId: string) => ['coach-conversations', profileId] as const;
const conversationKey = (profileId: string, id: string) =>
  ['coach-conversation', profileId, id] as const;

/** The profile's conversations, newest first. */
export function useCoachConversations(profileId: string) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: conversationsKey(profileId),
    queryFn: () => client.coach.conversations(profileId),
  });
}

export function useCoachConversation(profileId: string, conversationId: string | null) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: conversationKey(profileId, conversationId ?? ''),
    queryFn: () => client.coach.conversation(profileId, conversationId ?? ''),
    enabled: conversationId !== null,
  });
}

/** Caches the conversation an answer returned and refreshes the list and the usage log. */
function useCoachAnswer<T>(profileId: string, call: (input: T) => Promise<CoachSendResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (result) => {
      if (!result.ok) return;
      queryClient.setQueryData(
        conversationKey(profileId, result.conversation.id),
        result.conversation,
      );
      void queryClient.invalidateQueries({ queryKey: conversationsKey(profileId) });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: usageKey(profileId) }),
  });
}

/**
 * Sends a question with its context. A failure comes back as a result (the
 * text stays in the field); every call adds a row to the usage log.
 */
export function useSendCoachMessage(profileId: string) {
  const client = useEvullyClient();
  return useCoachAnswer(profileId, (input: Omit<SendCoachMessageInput, 'profileId'>) =>
    client.coach.send({ ...input, profileId }),
  );
}

/** Asks for the weekly or monthly summary (README §21.5); it starts a new conversation. */
export function useRequestCoachSummary(profileId: string) {
  const client = useEvullyClient();
  return useCoachAnswer(profileId, (input: Omit<RequestCoachSummaryInput, 'profileId'>) =>
    client.coach.summary({ ...input, profileId }),
  );
}

/** The local weekly check-in (README §21.6); it starts a new conversation. */
export function useRequestCoachCheckIn(profileId: string) {
  const client = useEvullyClient();
  return useCoachAnswer(profileId, (input: Omit<RequestCoachCheckInInput, 'profileId'>) =>
    client.coach.checkIn({ ...input, profileId }),
  );
}

/** A ready-made question of the local Coach (README §21.6); it starts a new conversation. */
export function useAskCoachQuestion(profileId: string) {
  const client = useEvullyClient();
  return useCoachAnswer(profileId, (input: Omit<AskCoachQuestionInput, 'profileId'>) =>
    client.coach.askLocal({ ...input, profileId }),
  );
}

const proposalsKey = (profileId: string, conversationId: string) =>
  ['coach-proposals', profileId, conversationId] as const;

/** Asks for a nutrition target proposal (README §21.5); it starts a new conversation. */
export function useRequestCoachProposal(profileId: string, local = false) {
  const client = useEvullyClient();
  return useCoachAnswer(profileId, (input: Omit<RequestCoachProposalInput, 'profileId'>) =>
    local
      ? client.coach.proposeLocalTarget({ ...input, profileId })
      : client.coach.proposeTarget({ ...input, profileId }),
  );
}

/** The proposals of a conversation; only proposal conversations have any. */
export function useCoachProposals(profileId: string, conversationId: string | null) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: proposalsKey(profileId, conversationId ?? ''),
    queryFn: () => client.coach.proposals(profileId, conversationId ?? ''),
    enabled: conversationId !== null,
  });
}

/** Aceitar, Editar or Rejeitar; an accepted proposal changes the target in force. */
export function useDecideCoachProposal(profileId: string, conversationId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<DecideCoachProposalInput, 'profileId'>) =>
      client.coach.decide({ ...input, profileId }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: proposalsKey(profileId, conversationId) }),
        queryClient.invalidateQueries({ queryKey: ['nutrition-target', profileId] }),
        queryClient.invalidateQueries({ queryKey: ['nutrition', profileId] }),
      ]),
  });
}

const workoutProposalsKey = (profileId: string, conversationId: string) =>
  ['coach-workout-proposals', profileId, conversationId] as const;

/** A workout plan proposal (README §21.5, alpha.5); nothing changes yet. */
export function useRequestCoachWorkoutProposal(profileId: string, local = false) {
  const client = useEvullyClient();
  return useCoachAnswer(profileId, (input: Omit<RequestCoachWorkoutProposalInput, 'profileId'>) =>
    local
      ? client.coach.proposeLocalWorkout({ ...input, profileId })
      : client.coach.proposeWorkout({ ...input, profileId }),
  );
}

/** The workout proposals of a conversation. */
export function useCoachWorkoutProposals(profileId: string, conversationId: string | null) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: workoutProposalsKey(profileId, conversationId ?? ''),
    queryFn: () => client.coach.workoutProposals(profileId, conversationId ?? ''),
    enabled: conversationId !== null,
  });
}

/** Aceitar, Editar or Rejeitar; an accepted proposal changes the plan. */
export function useDecideCoachWorkoutProposal(profileId: string, conversationId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<DecideCoachWorkoutProposalInput, 'profileId'>) =>
      client.coach.decideWorkout({ ...input, profileId }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: workoutProposalsKey(profileId, conversationId) }),
        queryClient.invalidateQueries({ queryKey: ['workout-plans', profileId] }),
      ]),
  });
}

/** Soft delete, after the screen's confirmation. */
export function useDeleteCoachConversation(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) =>
      client.coach.deleteConversation(profileId, conversationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: conversationsKey(profileId) }),
  });
}
