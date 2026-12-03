import { buildCoachContext, COACH_MODULES, parseLocalDate } from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  fixedClock,
  memoryCoach,
  noDialogs,
  noExportFiles,
  noImportFiles,
} from './helpers';

const person = { birthDate: null, sex: null, heightCm: null };
const today = parseLocalDate('2026-12-02');
const sources = {
  objective: 'fat_loss' as const,
  weights: [],
  measurements: [],
  sessions: [],
  plans: [],
  nutrition: [],
  nights: [{ date: '2026-12-01', value: 480 }],
  sleepTargetMinutes: 480,
  cardio: [],
  cardioTargetMinutes: null,
  steps: null,
  stepsTarget: null,
  habits: [],
};
const week = buildCoachContext(sources, COACH_MODULES, 7, today);

describe('local coach check-in and questions (README §21.6)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  // The Coach AI hidden (as in the installed app) and off: the check-in still works.
  const setup = async () => {
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] }, true);
    const app = await createTestApp(
      fixedClock('2026-12-02T12:00:00.000Z', '2026-12-02'),
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      { ...coach, available: false },
    );
    dispose = app.dispose;
    const lucas = await app.handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await app.handlers['profiles:create']({ ...person, name: 'Ana' });
    return { ...app, coach, lucas, ana };
  };

  it('works without the AI, a key or the network, and keeps the figures it read', async () => {
    const { handlers, lucas, coach } = await setup();
    const result = await handlers['coach:check-in']({ profileId: lucas.id, context: week });
    if (!result.ok) throw new Error('check-in failed');
    const { conversation } = result;
    expect(conversation).toMatchObject({
      title: 'Check-in da semana · 26/11 a 02/12',
      kind: 'checkin',
    });
    const [question, answer] = conversation.messages;
    expect(question?.sent?.promptVersion).toBe('coach.checkin@1');
    expect(question?.sent?.context.days).toBe(7);
    expect(answer).toMatchObject({ role: 'assistant', model: 'local', inputTokens: null });
    expect(answer?.content).toContain('O que faltou registrar\n• Nenhuma pesagem');
    expect(answer?.content).toContain('Sono registrado em 1 de 7 noites.');
    // Nothing went to the provider and the usage log, which counts its calls, is empty.
    expect(coach.state.chats).toHaveLength(0);
    expect((await handlers['coach:usage']({ profileId: lucas.id })).entries).toHaveLength(0);
  });

  it('only covers the last 7 days', async () => {
    const { handlers, lucas } = await setup();
    const month = buildCoachContext(sources, COACH_MODULES, 30, today);
    await expect(
      handlers['coach:check-in']({ profileId: lucas.id, context: month }),
    ).rejects.toMatchObject({ code: 'coach.checkin_period' });
  });

  it('keeps each profile apart', async () => {
    const { handlers, lucas, ana } = await setup();
    await handlers['coach:check-in']({ profileId: lucas.id, context: week });
    expect(await handlers['coach:conversations']({ profileId: lucas.id })).toHaveLength(1);
    expect(await handlers['coach:conversations']({ profileId: ana.id })).toHaveLength(0);
  });

  it('answers a ready-made question over 30 days, on the computer', async () => {
    const { handlers, lucas, ana, coach } = await setup();
    const month = buildCoachContext(sources, ['sleep'], 30, today);
    const result = await handlers['coach:ask-local']({
      profileId: lucas.id,
      question: 'sleep',
      context: month,
    });
    if (!result.ok) throw new Error('question failed');
    expect(result.conversation).toMatchObject({ title: 'Como está meu sono?', kind: 'question' });
    const [question, answer] = result.conversation.messages;
    expect(question?.sent?.promptVersion).toBe('coach.questions@1');
    expect(answer).toMatchObject({ model: 'local', inputTokens: null });
    expect(answer?.content).toContain('foi 1 noite registrada, com média de 8h00');
    expect(coach.state.chats).toHaveLength(0);
    expect(await handlers['coach:conversations']({ profileId: ana.id })).toHaveLength(0);
  });

  it('refuses a question without its module or period', async () => {
    const { handlers, lucas } = await setup();
    const call = (question: 'sleep' | 'pace', days: 7 | 30) =>
      handlers['coach:ask-local']({
        profileId: lucas.id,
        question,
        context: buildCoachContext(sources, ['sleep'], days, today),
      });
    await expect(call('sleep', 7)).rejects.toMatchObject({ code: 'coach.question_context' });
    await expect(call('pace', 30)).rejects.toMatchObject({ code: 'coach.question_context' });
  });
});
