import { coachContextSchema } from '@evully/contracts';
import {
  ANALYTICS_WINDOWS,
  buildCoachContext,
  COACH_MODULES,
  parseLocalDate,
} from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { seedClock, seedCoach, seedDemo, seedHealthFiles } from '../seed/demo-seed';
import { createTestApp, noDialogs, noExportFiles, noImportFiles, noTransferFiles } from './helpers';

const today = parseLocalDate('2026-11-03');

describe('coach context of a real history (README §21.5)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  // The main process refuses a context outside the schema, so months of
  // records must always fit in it, whatever the person chooses.
  it('fits the schema for every module and window of the demo profile', async () => {
    const clock = seedClock(today);
    const app = await createTestApp(
      clock,
      noDialogs,
      noImportFiles,
      { restart: () => undefined },
      noExportFiles,
      noTransferFiles,
      seedHealthFiles,
      seedCoach,
    );
    dispose = app.dispose;
    const { handlers } = app;
    const { profileId } = await seedDemo(handlers, clock, today);
    const [weights, workouts, nights, nutrition] = await Promise.all([
      handlers['weights:list']({ profileId }),
      handlers['workout-stats:get']({ profileId }),
      handlers['sleep:list']({ profileId }),
      handlers['nutrition:history']({ profileId }),
    ]);
    const sources = {
      objective: 'fat_loss' as const,
      weights: weights.map((w) => ({ date: w.measuredOn, value: w.weightKg })),
      measurements: [],
      sessions: workouts.map((w) => ({ date: w.startedAt.slice(0, 10), exercises: w.exercises })),
      plans: [],
      nutrition,
      nights: nights.map((n) => ({ date: n.sleepDate, value: n.durationMinutes })),
      sleepTargetMinutes: 480,
      cardio: [],
      cardioTargetMinutes: null,
      steps: null,
      stepsTarget: null,
      habits: [],
    };
    for (const days of ANALYTICS_WINDOWS) {
      const context = buildCoachContext(sources, COACH_MODULES, days, today);
      expect(coachContextSchema.safeParse(context).error?.issues ?? []).toEqual([]);
    }
  }, 120_000);
});
