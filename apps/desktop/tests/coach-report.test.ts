import {
  buildCoachContext,
  COACH_MODULES,
  parseLocalDate,
  type CoachContextSources,
} from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { renderReportHtml } from '../src/modules/coach/adapters/report-html';
import {
  createTestApp,
  fixedClock,
  memoryCoach,
  noDialogs,
  noExportFiles,
  noImportFiles,
} from './helpers';

const person = { birthDate: null, sex: null, heightCm: null };
const today = parseLocalDate('2026-12-03');
const empty: CoachContextSources = {
  objective: null,
  weights: [],
  measurements: [],
  sessions: [],
  plans: [],
  nutrition: [],
  nights: [],
  sleepTargetMinutes: null,
  cardio: [],
  cardioTargetMinutes: null,
  steps: null,
  stepsTarget: null,
  habits: [],
};
const context = buildCoachContext(empty, COACH_MODULES, 30, today);

describe('report for the professional (README §21.6)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  // The Coach AI hidden, as in the installed app: the report still works.
  const setup = async () => {
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] }, true);
    const app = await createTestApp(
      fixedClock('2026-12-03T12:00:00.000Z', '2026-12-03'),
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

  it('keeps the questions for the consultation per profile, and removes them softly', async () => {
    const { handlers, lucas, ana } = await setup();
    const [first] = await handlers['coach:add-consult-question']({
      profileId: lucas.id,
      text: '  Posso aumentar o cardio?  ',
    });
    expect(first?.text).toBe('Posso aumentar o cardio?');
    expect(await handlers['coach:consult-questions']({ profileId: ana.id })).toEqual([]);
    await expect(
      handlers['coach:remove-consult-question']({ profileId: ana.id, id: first?.id ?? '' }),
    ).rejects.toMatchObject({ code: 'coach.question_not_found' });
    expect(
      await handlers['coach:remove-consult-question']({ profileId: lucas.id, id: first?.id ?? '' }),
    ).toEqual([]);
  });

  it('saves the report with the questions, and exams only when marked', async () => {
    const { handlers, lucas, coach } = await setup();
    await handlers['coach:add-consult-question']({ profileId: lucas.id, text: 'Dúvida <b>' });
    const saved = await handlers['coach:export-report']({
      profileId: lucas.id,
      includeExams: false,
      context,
    });
    expect(saved).toEqual({ fileName: 'evully-relatorio-2026-12-03.pdf' });
    const [first] = coach.state.reports;
    expect(first?.report).toMatchObject({
      profileName: 'Lucas',
      exam: null,
      questions: ['Dúvida <b>'],
    });
    await handlers['coach:export-report']({ profileId: lucas.id, includeExams: true, context });
    expect(coach.state.reports[1]?.report.exam).toBe('missing');
    // The page escapes the person's text and loads nothing.
    if (!first) throw new Error('expected a saved report');
    const html = renderReportHtml(first.report);
    expect(html).toContain('Dúvida &lt;b&gt;');
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<script|<img|<link|https?:/);
  });

  it('covers only 30 or 60 days', async () => {
    const { handlers, lucas } = await setup();
    await expect(
      handlers['coach:export-report']({
        profileId: lucas.id,
        includeExams: false,
        context: buildCoachContext(empty, COACH_MODULES, 7, today),
      }),
    ).rejects.toMatchObject({ code: 'coach.report_period' });
  });
});
