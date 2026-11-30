import {
  isStepsHabit,
  localDateOf,
  useCardioOverview,
  useHabitHistory,
  useHabitHistories,
  useHabits,
  useMeasurementSummary,
  useNutritionHistory,
  useSleepLogs,
  useSleepTarget,
  useWeightSummary,
  useWorkoutPlans,
  useWorkoutStats,
} from '@evully/app-core';
import type { WorkoutStats } from '@evully/contracts';
import type { RoutineData } from './routine-comparison';
import type { TrainingData } from './training-comparison';

function useBodyData(profileId: string) {
  const { data: weight } = useWeightSummary(profileId);
  const { data: measurements } = useMeasurementSummary(profileId);
  return {
    weighed: weight?.series.length ? weight : null,
    measured: measurements?.items.filter((i) => i.series.length > 0) ?? [],
    objective: weight?.objective ?? measurements?.objective ?? null,
  };
}

function useActivityData(profileId: string) {
  const { data: cardio } = useCardioOverview(profileId);
  const { data: habits = [] } = useHabits(profileId);
  const stepsHabit = habits.find(isStepsHabit);
  const { data: steps = [] } = useHabitHistory(profileId, stepsHabit?.id ?? null);
  return {
    cardioSessions: cardio?.weeks.flatMap((w) => w.sessions) ?? [],
    cardioTarget: cardio?.target?.minutesPerWeek ?? null,
    stepsHabit,
    steps,
  };
}

/** What each module has recorded; every chart is built only from its own part. */
export function useStatsData(profileId: string) {
  const { data: nutrition = [] } = useNutritionHistory(profileId);
  const { data: nights = [] } = useSleepLogs(profileId);
  const { data: workouts = [] } = useWorkoutStats(profileId);
  return {
    ...useBodyData(profileId),
    ...useActivityData(profileId),
    training: useTrainingData(profileId, workouts),
    nutrition,
    nights,
    workouts,
  };
}

/** The records "Comparar períodos" reads for nutrition, sleep, cardio, steps and habits. */
export function useRoutineData(
  profileId: string,
  data: ReturnType<typeof useStatsData>,
): RoutineData {
  const { data: sleepTarget = null } = useSleepTarget(profileId);
  const { data: habits = [] } = useHabits(profileId);
  const others = habits.filter((h) => h.id !== data.stepsHabit?.id);
  const histories = useHabitHistories(
    profileId,
    others.map((h) => h.id),
  );
  return {
    weights: (data.weighed?.series ?? []).map((p) => ({ date: p.date, value: p.weightKg })),
    nutrition: data.nutrition,
    nights: data.nights.map((n) => ({ date: n.sleepDate, value: n.durationMinutes })),
    sleepTargetMinutes: sleepTarget?.minutesPerNight ?? null,
    cardio: data.cardioSessions.map((s) => ({
      date: s.sessionDate,
      minutes: s.durationMinutes,
      distanceKm: s.distanceKm,
    })),
    cardioTargetMinutes: data.cardioTarget,
    steps: data.steps,
    stepsTarget: data.stepsHabit?.targetValue ?? null,
    habits: others.map((h, i) => ({ ...h, history: histories[i] ?? [] })),
  };
}

/** Finished workouts by local date, and the weekdays of the active plans since their creation. */
function useTrainingData(profileId: string, workouts: WorkoutStats): TrainingData {
  const { data: plans = [] } = useWorkoutPlans(profileId);
  return {
    sessions: workouts.map((w) => ({ date: localDateOf(w.startedAt), exercises: w.exercises })),
    plans: plans
      .filter((p) => p.status === 'active')
      .map((p) => ({
        weekdays: p.days.flatMap((d) => (d.weekday === null ? [] : [d.weekday])),
        since: localDateOf(p.createdAt),
      })),
  };
}
