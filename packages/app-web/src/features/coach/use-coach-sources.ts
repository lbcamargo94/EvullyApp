import type { CoachContextSources } from '@evully/app-core';
import { useRoutineData, useStatsData } from '../stats/use-stats-data';

/**
 * The records the Coach context is computed from: the same ones the
 * statistics screen reads (README §20.1), so the numbers sent are the
 * numbers the person sees in "Comparar períodos".
 */
export function useCoachSources(profileId: string): CoachContextSources {
  const data = useStatsData(profileId);
  const routine = useRoutineData(profileId, data);
  return {
    objective: data.objective,
    weights: routine.weights,
    measurements: data.measured.map((item) => ({
      name: item.name,
      points: item.series.map((p) => ({ date: p.date, value: p.valueCm })),
    })),
    sessions: data.training.sessions,
    plans: data.training.plans,
    nutrition: routine.nutrition,
    nights: routine.nights,
    sleepTargetMinutes: routine.sleepTargetMinutes,
    cardio: routine.cardio,
    cardioTargetMinutes: routine.cardioTargetMinutes,
    steps: data.stepsHabit ? routine.steps : null,
    stepsTarget: routine.stepsTarget,
    habits: routine.habits.map((h) => ({
      name: h.name,
      type: h.type,
      targetValue: h.targetValue,
      history: h.history,
    })),
  };
}
