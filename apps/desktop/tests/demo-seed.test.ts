import { ConflictError, evolutionSummary, parseLocalDate } from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { seedClock, seedCoach, seedDemo, seedHealthFiles } from '../seed/demo-seed';
import type { IpcHandlers } from '../src/shared/ipc-channels';
import { createTestApp, noDialogs, noExportFiles, noImportFiles, noTransferFiles } from './helpers';

const today = parseLocalDate('2026-11-03');

/** Days with a weighing in the context sent with the demo Coach question. */
async function sentWeighings(handlers: IpcHandlers, profileId: string) {
  const [talk] = await handlers['coach:conversations']({ profileId });
  if (!talk) return 0;
  const { messages } = await handlers['coach:conversation']({ profileId, conversationId: talk.id });
  return messages[0]?.sent?.context.body?.weight?.current.days ?? 0;
}

describe('demo seed (npm run seed)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  it('builds a history in every module, leaves other profiles alone and runs once', async () => {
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
    const ana = await handlers['profiles:create']({
      name: 'Ana',
      birthDate: null,
      sex: null,
      heightCm: null,
    });

    const result = await seedDemo(handlers, clock, today);
    const profileId = result.profileId;
    expect(result.weights).toBeGreaterThan(90);
    expect(result.workouts).toBeGreaterThan(50);
    expect((await handlers['weights:list']({ profileId })).length).toBe(result.weights);
    expect((await handlers['workout-stats:get']({ profileId })).length).toBe(result.workouts);
    expect((await handlers['sleep:list']({ profileId })).length).toBe(result.nights);
    const exams = await handlers['health:list']({ profileId });
    expect(exams.length).toBe(result.exams);
    expect(exams[0]?.document?.fileName).toBe('laudo-exemplo.pdf');
    // Prepared, then turned off: the Coach stays hidden until the real-key test.
    expect(await handlers['coach:settings']({ profileId })).toMatchObject({
      enabled: false,
      model: 'gpt-demo-mini',
    });
    const usage = await handlers['coach:usage']({ profileId });
    expect(usage.entries.map((e) => [e.purpose, e.ok])).toEqual([
      ['proposal', true],
      ['proposal', true],
      ['proposal', true],
      ['summary', true],
      ['chat', true],
      ['connection_test', true],
      ['connection_test', false],
    ]);
    expect(await sentWeighings(handlers, profileId)).toBeGreaterThan(0);
    // The local check-in needs no AI (README §21.6).
    const talks = await handlers['coach:conversations']({ profileId });
    expect(talks.filter((t) => t.kind === 'checkin')).toHaveLength(1);
    expect(talks.filter((t) => t.kind === 'question')).toHaveLength(1);
    expect(await handlers['coach:consult-questions']({ profileId })).toHaveLength(2);
    const reviews = talks.filter((t) => t.title.startsWith('Revisão')).map((t) => t.title);
    expect(reviews).toEqual([
      expect.stringMatching(/^Revisão do treino · /),
      expect.stringMatching(/^Revisão da meta · /),
    ]);
    expect((await handlers['measurements:list']({ profileId })).length).toBe(9);
    expect((await handlers['nutrition:history']({ profileId })).length).toBeGreaterThan(100);
    expect((await handlers['cardio:overview']({ profileId })).target?.minutesPerWeek).toBe(150);
    expect(await handlers['projects:get-active']({ profileId })).toMatchObject({
      startDate: '2026-08-05',
    });
    const day = await handlers['nutrition:day']({ profileId, date: today });
    expect(day.totals.consumed.caloriesKcal).toBeGreaterThan(0);
    expect(day.totals.planned.caloriesKcal).toBeGreaterThan(day.totals.consumed.caloriesKcal);
    expect(await handlers['workout-sessions:open']({ profileId })).toBeNull();
    const reminders = await handlers['reminders:get']({ profileId });
    expect(reminders.preferences.filter((p) => p.enabled).map((p) => p.type)).toEqual([
      'weighing',
      'workout',
      'water',
      'habits',
      'weekly_summary',
    ]);
    // The stable right thigh leaves a tracking suggestion open in Sinais.
    const { open } = await handlers['recommendations:list']({ profileId });
    expect(open.find((sig) => sig.ruleId === 'tracking_suggestion')).toMatchObject({
      subjectKey: 'right_calf',
    });

    // 2026-11-03 is a Tuesday: today's planned workout is already finished (Hoje).
    const stats = await handlers['workout-stats:get']({ profileId });
    expect(stats.at(-1)).toMatchObject({ startedAt: clock.localToIso(today, '06:30') });
    expect(stats.at(-1)?.dayId).not.toBeNull();

    // Every line of "Últimos 14 dias" has data (README §13.3).
    const weights = await handlers['weights:list']({ profileId });
    const { items } = await handlers['measurements:summary']({ profileId });
    const plans = await handlers['workout-plans:list']({ profileId });
    const summary = evolutionSummary(
      {
        weights: weights.map((w) => ({ date: w.measuredOn, value: w.weightKg })),
        waist: (items.find((i) => i.bodyRegion === 'waist')?.series ?? []).map((p) => ({
          date: p.date,
          value: p.valueCm,
        })),
        workouts: stats.map((w) => ({
          date: new Date(w.startedAt).toLocaleDateString('sv-SE'),
          value: w.exercises.reduce((sum, e) => sum + e.volumeKg, 0),
        })),
        plannedWeekdays: plans.flatMap((p) =>
          p.days.flatMap((d) => (d.weekday ? [d.weekday] : [])),
        ),
        protein: (await handlers['nutrition:history']({ profileId })).map((d) => ({
          date: d.date,
          value: d.proteinG,
        })),
        sleep: (await handlers['sleep:list']({ profileId })).map((n) => ({
          date: n.sleepDate,
          value: n.durationMinutes,
        })),
      },
      today,
    );
    expect(Object.values(summary).every((line) => line !== null)).toBe(true);

    expect(await handlers['weights:list']({ profileId: ana.id })).toEqual([]);
    expect(await handlers['workout-stats:get']({ profileId: ana.id })).toEqual([]);
    await expect(seedDemo(handlers, clock, today)).rejects.toThrow(ConflictError);
  }, 120_000);
});
