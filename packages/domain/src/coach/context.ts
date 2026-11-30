import { measurementComparison, weightComparison } from '../analytics/body';
import {
  cardioComparison,
  habitComparison,
  nutritionComparison,
  sleepComparison,
  stepsComparison,
  type CardioInput,
  type NutritionDayInput,
} from '../analytics/routine';
import {
  trainingComparison,
  type PlanSchedule,
  type TrainingSession,
  type TrainingWindow,
} from '../analytics/training';
import { windowRanges, type AnalyticsWindow, type PeriodComparison } from '../analytics/windows';
import type { HabitType } from '../habits/habit';
import type { LocalDate } from '../local-date';
import type { StatPoint } from '../stats/series';
import type { Objective } from '../tracking/types';

/** The shape of what is sent; the contracts schema checks it again in main. */
export const COACH_CONTEXT_VERSION = 'coach.context@1' as const;

/** Modules the person can send (README §21.5). Health exams (§24) are not one of them. */
export const COACH_MODULES = [
  'body',
  'training',
  'nutrition',
  'sleep',
  'activity',
  'habits',
] as const;
export type CoachModule = (typeof COACH_MODULES)[number];

/** The records the Analytics Engine reads, as the statistics screen gathers them. */
export interface CoachContextSources {
  objective: Objective | null;
  weights: readonly StatPoint[];
  measurements: readonly { name: string; points: readonly StatPoint[] }[];
  sessions: readonly TrainingSession[];
  plans: readonly PlanSchedule[];
  nutrition: readonly NutritionDayInput[];
  nights: readonly StatPoint[];
  sleepTargetMinutes: number | null;
  cardio: readonly CardioInput[];
  cardioTargetMinutes: number | null;
  /** Null when the profile does not track steps. */
  steps: readonly StatPoint[] | null;
  stepsTarget: number | null;
  habits: readonly {
    name: string;
    type: HabitType;
    targetValue: number | null;
    history: readonly StatPoint[];
  }[];
}

type Pair<T> = { current: T; previous: T };

const pairOf = <T>({ current, previous }: PeriodComparison<T>): Pair<T> => ({ current, previous });

/** At most this many records go with a window (README §21.3: only what is needed). */
export const COACH_MAX_RECORDS = 30;

/** The latest record of each exercise, newest last, capped. */
function latestRecords(records: TrainingWindow['records']) {
  const byExercise = new Map<string, TrainingWindow['records'][number]>();
  for (const record of records) {
    byExercise.delete(record.exerciseId);
    byExercise.set(record.exerciseId, record);
  }
  return [...byExercise.values()].slice(-COACH_MAX_RECORDS);
}

/**
 * Training without exercise ids: the name says enough to the model. Only the
 * latest record of each exercise goes, with the count of all of them.
 */
function training(window: TrainingWindow) {
  return {
    workouts: window.workouts,
    sets: window.sets,
    volumeKg: window.volumeKg,
    adherence: window.adherence,
    groups: window.groups.map((g) => ({ ...g })),
    recordCount: window.records.length,
    records: latestRecords(window.records).map((r) => ({
      date: r.date as string,
      exercise: r.name,
      kind: r.kind,
      weightKg: r.weightKg,
      repetitions: r.repetitions,
      previous: r.previous,
    })),
  };
}

/**
 * The context of a Coach message (README §21.3): only the chosen modules,
 * only figures already computed on the computer by the Analytics Engine for
 * the window and the window before it. Nothing is estimated here; a module
 * without records is sent with its empty figures, so the model can say so.
 */
export function buildCoachContext(
  sources: CoachContextSources,
  modules: readonly CoachModule[],
  days: AnalyticsWindow,
  today: LocalDate,
) {
  const chosen = new Set(modules);
  const ranges = windowRanges(days, today);
  const measurements = sources.measurements.flatMap((m) => {
    const pair = pairOf(measurementComparison(m.points, days, today));
    return pair.current.days + pair.previous.days === 0 ? [] : [{ name: m.name, ...pair }];
  });
  const trainingPair = trainingComparison(sources.sessions, sources.plans, days, today);

  return {
    version: COACH_CONTEXT_VERSION,
    today: today as string,
    days,
    ranges: {
      current: { from: ranges.current.from as string, to: ranges.current.to as string },
      previous: { from: ranges.previous.from as string, to: ranges.previous.to as string },
    },
    objective: sources.objective,
    ...(chosen.has('body') && {
      body: {
        weight:
          sources.weights.length === 0
            ? null
            : pairOf(weightComparison(sources.weights, days, today)),
        measurements,
      },
    }),
    ...(chosen.has('training') && {
      training: {
        current: training(trainingPair.current),
        previous: training(trainingPair.previous),
      },
    }),
    ...(chosen.has('nutrition') && {
      nutrition: pairOf(nutritionComparison(sources.nutrition, days, today)),
    }),
    ...(chosen.has('sleep') && {
      sleep: pairOf(sleepComparison(sources.nights, sources.sleepTargetMinutes, days, today)),
    }),
    ...(chosen.has('activity') && {
      activity: {
        cardio: pairOf(cardioComparison(sources.cardio, sources.cardioTargetMinutes, days, today)),
        steps:
          sources.steps === null
            ? null
            : pairOf(stepsComparison(sources.steps, sources.stepsTarget, days, today)),
      },
    }),
    ...(chosen.has('habits') && {
      habits: sources.habits.map((h) => ({
        name: h.name,
        type: h.type,
        ...pairOf(habitComparison(h, h.history, days, today)),
      })),
    }),
  };
}

export type CoachContextDraft = ReturnType<typeof buildCoachContext>;

/** Title of a new conversation: its first question, on one line, up to 60 characters. */
export function coachConversationTitle(message: string): string {
  const line = message.replace(/\s+/g, ' ').trim();
  return line.length <= 60 ? line : `${line.slice(0, 59).trimEnd()}…`;
}

/** The summaries the person can ask for (README §21.5): the last 7 or 30 days. */
export type CoachSummaryPeriod = 'week' | 'month';
export const COACH_SUMMARY_DAYS: Record<CoachSummaryPeriod, 7 | 30> = { week: 7, month: 30 };

const SUMMARY_NAMES: Record<CoachSummaryPeriod, string> = {
  week: 'Resumo da semana',
  month: 'Resumo do mês',
};

/** The request stored as the person's message of a summary. */
export function coachSummaryQuestion(period: CoachSummaryPeriod): string {
  return period === 'week' ? 'Faça o resumo da minha semana.' : 'Faça o resumo do meu mês.';
}

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Title of a summary: its name and its days, such as "Resumo da semana · 24/11 a 30/11". */
export function coachSummaryTitle(
  period: CoachSummaryPeriod,
  range: { from: string; to: string },
): string {
  return `${SUMMARY_NAMES[period]} · ${dayMonth(range.from)} a ${dayMonth(range.to)}`;
}

/** How many earlier messages go with a new one (README §21.3: only what is needed). */
export const COACH_HISTORY_MESSAGES = 10;

/** The last earlier messages sent with a new one, oldest first. */
export function coachHistory<T>(messages: readonly T[], limit = COACH_HISTORY_MESSAGES): T[] {
  return limit <= 0 ? [] : messages.slice(-limit);
}
