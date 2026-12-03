import type { ExportCoachReportInput } from '@evully/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEvullyClient } from '../../client-context';

const questionsKey = (profileId: string) => ['coach-consult-questions', profileId] as const;

/** Questions for the consultation (README §21.6), oldest first. */
export function useConsultQuestions(profileId: string) {
  const client = useEvullyClient();
  return useQuery({
    queryKey: questionsKey(profileId),
    queryFn: () => client.coach.consultQuestions(profileId),
  });
}

export function useAddConsultQuestion(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => client.coach.addConsultQuestion(profileId, text),
    onSuccess: (list) => queryClient.setQueryData(questionsKey(profileId), list),
  });
}

export function useRemoveConsultQuestion(profileId: string) {
  const client = useEvullyClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => client.coach.removeConsultQuestion(profileId, id),
    onSuccess: (list) => queryClient.setQueryData(questionsKey(profileId), list),
  });
}

/** "Gerar relatório em PDF": made and saved on the computer; null when canceled. */
export function useExportCoachReport(profileId: string) {
  const client = useEvullyClient();
  return useMutation({
    mutationFn: (input: Omit<ExportCoachReportInput, 'profileId'>) =>
      client.coach.exportReport({ ...input, profileId }),
  });
}
