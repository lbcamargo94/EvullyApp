import { ValidationError } from '../errors';
import type { MuscleGroup } from '../workouts/exercise';
import type { Prescription } from '../workouts/plan';

/**
 * Workout plan proposals of the Coach (README §21.5, alpha.5). For each
 * exercise of one plan the app computes fixed options: sets −1 or +1, a rep
 * range from a fixed list and a swap for another exercise of the same muscle
 * group in the catalog. The AI picks up to three changes by id and explains
 * why (README §22); the plan only changes when the person accepts.
 */

/** Rep ranges offered, besides keeping the current one. */
export const COACH_REP_RANGES = [
  [4, 6],
  [6, 8],
  [8, 10],
  [8, 12],
  [10, 12],
  [12, 15],
  [15, 20],
] as const;
/** Catalog exercises offered as a swap for each plan exercise. */
export const COACH_MAX_SWAPS = 6;
/** Changes one proposal may carry. */
export const COACH_MAX_CHANGES = 3;

const MIN_SETS = 1;
const MAX_SETS = 20;

/** One exercise of the plan as the proposal keeps it (its ids stay local). */
export interface CoachPlanItem {
  /** Short reference sent instead of the id, such as "e1". */
  ref: string;
  planExerciseId: string;
  dayId: string;
  day: string;
  exerciseId: string;
  exercise: string;
  muscleGroup: MuscleGroup;
  prescription: Prescription;
}

export interface CoachPlanSnapshot {
  planId: string;
  planName: string;
  items: CoachPlanItem[];
}

export interface CoachSetsOption {
  id: string;
  sets: number;
}
export interface CoachRepsOption {
  id: string;
  minReps: number;
  maxReps: number;
}
export interface CoachSwapOption {
  id: string;
  exerciseId: string;
  exercise: string;
}

export interface CoachItemOptions {
  ref: string;
  sets: CoachSetsOption[];
  reps: CoachRepsOption[];
  swaps: CoachSwapOption[];
}

/** A catalog exercise the profile can use (active, system or own). */
export interface CoachCatalogExercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
}

/** The plan exercises in plan order, with short references "e1", "e2"… */
export function coachPlanSnapshot(plan: {
  id: string;
  name: string;
  days: readonly {
    id: string;
    name: string;
    exercises: readonly {
      id: string;
      exerciseId: string;
      exerciseName: string;
      muscleGroup: MuscleGroup;
      prescription: Prescription;
    }[];
  }[];
}): CoachPlanSnapshot {
  const items = plan.days.flatMap((day) =>
    day.exercises.map((e) => ({
      planExerciseId: e.id,
      dayId: day.id,
      day: day.name,
      exerciseId: e.exerciseId,
      exercise: e.exerciseName,
      muscleGroup: e.muscleGroup,
      prescription: e.prescription,
    })),
  );
  return {
    planId: plan.id,
    planName: plan.name,
    items: items.map((item, i) => ({ ref: `e${i + 1}`, ...item })),
  };
}

const rangeId = ([min, max]: readonly [number, number]) => `reps_${min}_${max}`;

/**
 * The options of every exercise. "keep" is always one; sets stay within
 * 1–20, rep ranges only apply to exercises by repetitions, and swaps are
 * catalog exercises of the same muscle group that are not in that day yet.
 */
export function coachWorkoutOptions(
  snapshot: CoachPlanSnapshot,
  catalog: readonly CoachCatalogExercise[],
): CoachItemOptions[] {
  return snapshot.items.map((item) => {
    const { sets, targetType, minReps, maxReps } = item.prescription;
    const setOptions = [
      { id: 'keep', sets },
      { id: 'minus_1', sets: sets - 1 },
      { id: 'plus_1', sets: sets + 1 },
    ].filter((o) => o.sets >= MIN_SETS && o.sets <= MAX_SETS);
    const reps =
      targetType === 'reps'
        ? COACH_REP_RANGES.filter(([min, max]) => min !== minReps || max !== maxReps).map(
            (range) => ({ id: rangeId(range), minReps: range[0], maxReps: range[1] }),
          )
        : [];
    const inDay = new Set(
      snapshot.items.filter((i) => i.dayId === item.dayId).map((i) => i.exerciseId),
    );
    const swaps = catalog
      .filter((e) => e.muscleGroup === item.muscleGroup && !inDay.has(e.id))
      .slice(0, COACH_MAX_SWAPS)
      .map((e, i) => ({ id: `t${i + 1}`, exerciseId: e.id, exercise: e.name }));
    return { ref: item.ref, sets: setOptions, reps, swaps };
  });
}

/** One change as the AI answers it: ids of the options, "keep" when unchanged. */
export interface CoachWorkoutChoice {
  item: string;
  sets: string;
  reps: string;
  swap: string;
}

/** What one exercise looks like before or after a change. */
export interface CoachPlanItemState {
  exerciseId: string;
  exercise: string;
  sets: number;
  minReps: number | null;
  maxReps: number | null;
}

export interface CoachWorkoutChange {
  planExerciseId: string;
  ref: string;
  day: string;
  before: CoachPlanItemState;
  after: CoachPlanItemState;
}

const refused = () =>
  new ValidationError('coach.proposal_option', 'The answer chose an option that is not offered');

export const coachItemState = (item: CoachPlanItem): CoachPlanItemState => ({
  exerciseId: item.exerciseId,
  exercise: item.exercise,
  sets: item.prescription.sets,
  minReps: item.prescription.minReps,
  maxReps: item.prescription.maxReps,
});

/** The option of that id; null for "keep" (when keeping is not itself a listed option). */
function optionOf<T extends { id: string }>(list: readonly T[], id: string): T | null {
  const option = list.find((o) => o.id === id);
  if (option) return option;
  if (id === 'keep') return null;
  throw refused();
}

function afterOf(
  before: CoachPlanItemState,
  options: CoachItemOptions,
  choice: CoachWorkoutChoice,
) {
  const sets = optionOf(options.sets, choice.sets);
  const reps = optionOf(options.reps, choice.reps);
  const swap = optionOf(options.swaps, choice.swap);
  if (!sets) throw refused();
  const exercise = swap ? { exerciseId: swap.exerciseId, exercise: swap.exercise } : before;
  const range = reps ?? before;
  return {
    exerciseId: exercise.exerciseId,
    exercise: exercise.exercise,
    sets: sets.sets,
    minReps: range.minReps,
    maxReps: range.maxReps,
  };
}

function changeOf(
  item: CoachPlanItem,
  options: CoachItemOptions,
  choice: CoachWorkoutChoice,
): CoachWorkoutChange | null {
  const before = coachItemState(item);
  const after = afterOf(before, options, choice);
  const same = (Object.keys(before) as (keyof CoachPlanItemState)[]).every(
    (k) => before[k] === after[k],
  );
  return same
    ? null
    : { planExerciseId: item.planExerciseId, ref: item.ref, day: item.day, before, after };
}

/**
 * The changes the answer chose, in plan order. An unknown exercise or
 * option, an exercise chosen twice or more than three changes are refused;
 * a choice that keeps everything is dropped.
 */
export function pickCoachWorkout(
  snapshot: CoachPlanSnapshot,
  options: readonly CoachItemOptions[],
  choices: readonly CoachWorkoutChoice[],
): CoachWorkoutChange[] {
  if (choices.length > COACH_MAX_CHANGES) throw refused();
  if (new Set(choices.map((c) => c.item)).size !== choices.length) throw refused();
  const changes = choices.flatMap((choice) => {
    const item = snapshot.items.find((i) => i.ref === choice.item);
    const itemOptions = options.find((o) => o.ref === choice.item);
    if (!item || !itemOptions) throw refused();
    const change = changeOf(item, itemOptions, choice);
    return change ? [change] : [];
  });
  const order = snapshot.items.map((i) => i.ref);
  return changes.sort((a, b) => order.indexOf(a.ref) - order.indexOf(b.ref));
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

/**
 * Structured output asked of the provider: up to three changes, each with the
 * exercise and one option id of each kind ("keep" when unchanged), and the
 * explanation. Strict; the pick is checked again in main.
 */
export function coachWorkoutFormat(options: readonly CoachItemOptions[]) {
  const ids = (pick: (o: CoachItemOptions) => readonly { id: string }[]) =>
    unique(['keep', ...options.flatMap((o) => pick(o).map((x) => x.id))]);
  return {
    name: 'workout_plan_proposal',
    schema: {
      type: 'object',
      properties: {
        changes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              item: { type: 'string', enum: options.map((o) => o.ref) },
              sets: { type: 'string', enum: ids((o) => o.sets) },
              reps: { type: 'string', enum: ids((o) => o.reps) },
              swap: { type: 'string', enum: ids((o) => o.swaps) },
            },
            required: ['item', 'sets', 'reps', 'swap'],
            additionalProperties: false,
          },
        },
        explanation: { type: 'string' },
      },
      required: ['changes', 'explanation'],
      additionalProperties: false,
    },
  };
}

/** The request stored as the person's message of a workout proposal. */
export const COACH_WORKOUT_QUESTION = 'Proponha ajustes no meu plano de treino.';

const target = (p: Prescription) =>
  p.targetType === 'reps'
    ? { reps: [p.minReps, p.maxReps] }
    : { seconds: [p.minSeconds, p.maxSeconds] };

/** What goes after the question: the plan and the options, without database ids. */
export function coachWorkoutRequest(
  snapshot: CoachPlanSnapshot,
  options: readonly CoachItemOptions[],
): string {
  const plan = {
    name: snapshot.planName,
    exercises: snapshot.items.map((i) => ({
      ref: i.ref,
      day: i.day,
      exercise: i.exercise,
      muscleGroup: i.muscleGroup,
      sets: i.prescription.sets,
      ...target(i.prescription),
    })),
  };
  const offered = options.map((o) => ({
    ref: o.ref,
    sets: o.sets,
    reps: o.reps,
    swaps: o.swaps.map(({ id, exercise }) => ({ id, exercise })),
  }));
  return `${COACH_WORKOUT_QUESTION}\n\nPlano e opções (JSON):\n${JSON.stringify({ plan, options: offered })}`;
}

/** Title of a workout proposal conversation, such as "Proposta de treino · 01/12". */
export function coachWorkoutTitle(today: string): string {
  return `Proposta de treino · ${today.slice(8, 10)}/${today.slice(5, 7)}`;
}

/** True when the plan exercise still looks as it did when the proposal was made. */
export function coachItemUnchanged(
  before: CoachPlanItemState,
  current: CoachPlanItemState | null,
): boolean {
  if (!current) return false;
  return (Object.keys(before) as (keyof CoachPlanItemState)[])
    .filter((k) => k !== 'exercise')
    .every((k) => before[k] === current[k]);
}
