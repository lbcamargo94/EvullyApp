import { describe, expect, it } from 'vitest';
import {
  COACH_WORKOUT_INSTRUCTIONS,
  COACH_WORKOUT_PROMPT_VERSION,
  coachInstructionsFor,
  coachItemUnchanged,
  coachPlanSnapshot,
  coachWorkoutFormat,
  coachWorkoutOptions,
  coachWorkoutRequest,
  coachWorkoutTitle,
  pickCoachWorkout,
  type Prescription,
} from '../src';

const reps = (sets: number, min: number, max: number): Prescription => ({
  sets,
  targetType: 'reps',
  minReps: min,
  maxReps: max,
  minSeconds: null,
  maxSeconds: null,
  perSide: false,
  minRir: 1,
  maxRir: 2,
  minRestSeconds: 90,
  maxRestSeconds: 120,
  notes: null,
});
const plank: Prescription = {
  ...reps(3, 1, 1),
  targetType: 'seconds',
  minReps: null,
  maxReps: null,
  minSeconds: 30,
  maxSeconds: 45,
};

const snapshot = coachPlanSnapshot({
  id: 'plan-1',
  name: 'Cutting',
  days: [
    {
      id: 'day-1',
      name: 'PUSH',
      exercises: [
        {
          id: 'pe-1',
          exerciseId: 'bench',
          exerciseName: 'Supino reto',
          muscleGroup: 'chest',
          prescription: reps(3, 6, 8),
        },
        {
          id: 'pe-2',
          exerciseId: 'fly',
          exerciseName: 'Crucifixo',
          muscleGroup: 'chest',
          prescription: reps(1, 10, 12),
        },
      ],
    },
    {
      id: 'day-2',
      name: 'CORE',
      exercises: [
        {
          id: 'pe-3',
          exerciseId: 'plank',
          exerciseName: 'Prancha',
          muscleGroup: 'core',
          prescription: plank,
        },
      ],
    },
  ],
});
const catalog = [
  { id: 'bench', name: 'Supino reto', muscleGroup: 'chest' as const },
  { id: 'fly', name: 'Crucifixo', muscleGroup: 'chest' as const },
  { id: 'incline', name: 'Supino inclinado', muscleGroup: 'chest' as const },
  { id: 'row', name: 'Remada', muscleGroup: 'back' as const },
];
const options = coachWorkoutOptions(snapshot, catalog);

describe('coach workout proposals (README §21.5, alpha.5)', () => {
  it('refers to exercises by short refs, in plan order', () => {
    expect(snapshot.items.map((i) => [i.ref, i.planExerciseId, i.day])).toEqual([
      ['e1', 'pe-1', 'PUSH'],
      ['e2', 'pe-2', 'PUSH'],
      ['e3', 'pe-3', 'CORE'],
    ]);
  });

  it('offers sets within 1–20, other rep ranges and swaps of the same group', () => {
    const [bench, fly, core] = options;
    expect(bench?.sets).toEqual([
      { id: 'keep', sets: 3 },
      { id: 'minus_1', sets: 2 },
      { id: 'plus_1', sets: 4 },
    ]);
    expect(fly?.sets.map((o) => o.id)).toEqual(['keep', 'plus_1']);
    expect(bench?.reps.map((o) => o.id)).not.toContain('reps_6_8');
    expect(bench?.reps).toContainEqual({ id: 'reps_8_12', minReps: 8, maxReps: 12 });
    // Only exercises not already in that day.
    expect(bench?.swaps).toEqual([
      { id: 't1', exerciseId: 'incline', exercise: 'Supino inclinado' },
    ]);
    // A timed exercise has no rep ranges; nothing of its group to swap with.
    expect(core).toMatchObject({ reps: [], swaps: [] });
  });

  it('picks the chosen options and drops a choice that keeps everything', () => {
    const changes = pickCoachWorkout(snapshot, options, [
      { item: 'e3', sets: 'plus_1', reps: 'keep', swap: 'keep' },
      { item: 'e1', sets: 'keep', reps: 'reps_8_12', swap: 't1' },
      { item: 'e2', sets: 'keep', reps: 'keep', swap: 'keep' },
    ]);
    expect(changes).toEqual([
      {
        planExerciseId: 'pe-1',
        ref: 'e1',
        day: 'PUSH',
        before: { exerciseId: 'bench', exercise: 'Supino reto', sets: 3, minReps: 6, maxReps: 8 },
        after: {
          exerciseId: 'incline',
          exercise: 'Supino inclinado',
          sets: 3,
          minReps: 8,
          maxReps: 12,
        },
      },
      {
        planExerciseId: 'pe-3',
        ref: 'e3',
        day: 'CORE',
        before: { exerciseId: 'plank', exercise: 'Prancha', sets: 3, minReps: null, maxReps: null },
        after: { exerciseId: 'plank', exercise: 'Prancha', sets: 4, minReps: null, maxReps: null },
      },
    ]);
  });

  it.each([
    [[{ item: 'e9', sets: 'keep', reps: 'keep', swap: 'keep' }]],
    [[{ item: 'e2', sets: 'minus_1', reps: 'keep', swap: 'keep' }]],
    [[{ item: 'e3', sets: 'keep', reps: 'reps_8_12', swap: 'keep' }]],
    [[{ item: 'e1', sets: 'keep', reps: 'keep', swap: 't7' }]],
    [
      [
        { item: 'e1', sets: 'plus_1', reps: 'keep', swap: 'keep' },
        { item: 'e1', sets: 'minus_1', reps: 'keep', swap: 'keep' },
      ],
    ],
    [
      ['e1', 'e2', 'e3', 'e1'].map((item) => ({
        item,
        sets: 'keep',
        reps: 'keep',
        swap: 'keep',
      })),
    ],
  ])('refuses an option that is not offered (%#)', (choices) => {
    expect(() => pickCoachWorkout(snapshot, options, choices)).toThrow(
      expect.objectContaining({ code: 'coach.proposal_option' }),
    );
  });

  it('asks for a strict answer with the offered ids', () => {
    const format = coachWorkoutFormat(options);
    const item = format.schema.properties.changes.items.properties;
    expect(item.item.enum).toEqual(['e1', 'e2', 'e3']);
    expect(item.sets.enum).toEqual(['keep', 'minus_1', 'plus_1']);
    expect(item.swap.enum).toEqual(['keep', 't1']);
    expect(format.schema.additionalProperties).toBe(false);
  });

  it('sends the plan and options without database ids', () => {
    const request = coachWorkoutRequest(snapshot, options);
    expect(request).toContain('"ref":"e1"');
    expect(request).toContain('"seconds":[30,45]');
    for (const id of ['pe-1', 'day-1', 'plan-1', 'incline', 'bench']) {
      expect(request).not.toContain(`"${id}"`);
    }
    expect(coachWorkoutTitle('2026-12-01')).toBe('Proposta de treino · 01/12');
    expect(coachInstructionsFor(COACH_WORKOUT_PROMPT_VERSION)).toBe(COACH_WORKOUT_INSTRUCTIONS);
  });

  it('tells whether a plan exercise changed since the proposal', () => {
    const before = {
      exerciseId: 'bench',
      exercise: 'Supino reto',
      sets: 3,
      minReps: 6,
      maxReps: 8,
    };
    expect(coachItemUnchanged(before, { ...before, exercise: 'Supino' })).toBe(true);
    expect(coachItemUnchanged(before, { ...before, sets: 4 })).toBe(false);
    expect(coachItemUnchanged(before, null)).toBe(false);
  });
});
