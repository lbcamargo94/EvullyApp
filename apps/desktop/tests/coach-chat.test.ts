import { buildCoachContext, parseLocalDate, type CoachContextSources } from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { OpenAIProvider } from '../src/modules/coach/adapters/openai-provider';
import {
  createTestApp,
  fixedClock,
  memoryCoach,
  noDialogs,
  noExportFiles,
  noImportFiles,
} from './helpers';

const person = { birthDate: null, sex: null, heightCm: null };
const KEY = 'sk-test-0123456789abcdefghij';

const sources: CoachContextSources = {
  objective: 'maintenance',
  weights: [{ date: '2026-11-26', value: 80 }],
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
const context = buildCoachContext(sources, ['body', 'sleep'], 7, parseLocalDate('2026-11-27'));
const month = buildCoachContext(sources, ['body'], 30, parseLocalDate('2026-11-27'));

describe('coach chat (README §21.5)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  const setup = async () => {
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] });
    const app = await createTestApp(
      fixedClock('2026-11-27T12:00:00.000Z', '2026-11-27'),
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      coach,
    );
    dispose = app.dispose;
    const lucas = await app.handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await app.handlers['profiles:create']({ ...person, name: 'Ana' });
    const ready = async (profileId: string) => {
      await app.handlers['coach:set-enabled']({ profileId, enabled: true });
      await app.handlers['coach:save-key']({ profileId, apiKey: KEY });
      await app.handlers['coach:set-model']({ profileId, model: 'gpt-x' });
    };
    return { ...app, coach, lucas, ana, ready };
  };

  it('refuses while off and asks for a model and a key first', async () => {
    const { handlers, lucas, coach } = await setup();
    const send = () =>
      handlers['coach:send']({
        profileId: lucas.id,
        conversationId: null,
        message: 'Como estou?',
        context,
      });
    await expect(send()).rejects.toMatchObject({ code: 'coach.disabled' });
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    expect(await send()).toEqual({ ok: false, error: 'no_model' });
    await handlers['coach:set-model']({ profileId: lucas.id, model: 'gpt-x' });
    expect(await send()).toEqual({ ok: false, error: 'no_key' });
    expect(coach.state.chats).toHaveLength(0);
  });

  it('sends the context with the question and saves exactly what was sent', async () => {
    const { handlers, lucas, coach, ready } = await setup();
    await ready(lucas.id);
    const first = await handlers['coach:send']({
      profileId: lucas.id,
      conversationId: null,
      message: 'Como está meu peso?',
      context,
    });
    if (!first.ok) throw new Error('expected an answer');
    expect(first.conversation.title).toBe('Como está meu peso?');
    const [question, answer] = first.conversation.messages;
    expect(question).toMatchObject({
      role: 'user',
      content: 'Como está meu peso?',
      sent: { promptVersion: 'coach.chat@1', context, earlierMessages: 0 },
    });
    expect(answer).toMatchObject({
      role: 'assistant',
      content: 'Resposta de teste.',
      sent: null,
      model: 'gpt-x',
      inputTokens: 120,
      outputTokens: 30,
    });

    const request = coach.state.chats[0];
    expect(request?.model).toBe('gpt-x');
    expect(request?.apiKey).toBe(KEY);
    expect(request?.instructions).toContain('Não calcule');
    expect(request?.messages).toHaveLength(1);
    expect(request?.messages[0]?.content).toContain(JSON.stringify(context));

    const second = await handlers['coach:send']({
      profileId: lucas.id,
      conversationId: first.conversation.id,
      message: 'E o sono?',
      context,
    });
    if (!second.ok) throw new Error('expected an answer');
    expect(second.conversation.messages).toHaveLength(4);
    expect(second.conversation.messages[2]?.sent?.earlierMessages).toBe(2);
    // Earlier messages go as plain text, without their old context.
    expect(coach.state.chats[1]?.messages.map((m) => m.content)).toEqual([
      'Como está meu peso?',
      'Resposta de teste.',
      expect.stringContaining('E o sono?'),
    ]);

    const usage = await handlers['coach:usage']({ profileId: lucas.id });
    expect(usage.entries.filter((e) => e.purpose === 'chat')).toHaveLength(2);
    expect(usage.last30Days.inputTokens).toBe(240);
  });

  it('refuses a context with anything outside the schema, such as an exam', async () => {
    const { handlers, lucas, coach, ready } = await setup();
    await ready(lucas.id);
    await expect(
      handlers['coach:send']({
        profileId: lucas.id,
        conversationId: null,
        message: 'Oi',
        context: { ...context, health: { exams: [] } } as never,
      }),
    ).rejects.toThrow();
    expect(coach.state.chats).toHaveLength(0);
  });

  it('keeps nothing but the usage row when the call fails', async () => {
    const { handlers, lucas, coach, ready } = await setup();
    await ready(lucas.id);
    coach.state.answer = { ok: false, error: 'rate_limited' };
    expect(
      await handlers['coach:send']({
        profileId: lucas.id,
        conversationId: null,
        message: 'Oi',
        context,
      }),
    ).toEqual({ ok: false, error: 'rate_limited' });
    expect(await handlers['coach:conversations']({ profileId: lucas.id })).toEqual([]);
    const usage = await handlers['coach:usage']({ profileId: lucas.id });
    expect(usage.entries[0]).toMatchObject({ purpose: 'chat', ok: false, error: 'rate_limited' });
  });

  it('isolates profiles and soft-deletes a conversation (README §6.1)', async () => {
    const { handlers, lucas, ana, db, ready } = await setup();
    await ready(lucas.id);
    await ready(ana.id);
    const sent = await handlers['coach:send']({
      profileId: lucas.id,
      conversationId: null,
      message: 'Oi',
      context,
    });
    if (!sent.ok) throw new Error('expected an answer');
    const id = sent.conversation.id;
    expect(await handlers['coach:conversations']({ profileId: ana.id })).toEqual([]);
    await expect(
      handlers['coach:conversation']({ profileId: ana.id, conversationId: id }),
    ).rejects.toMatchObject({ code: 'coach.conversation_not_found' });
    await expect(
      handlers['coach:send']({ profileId: ana.id, conversationId: id, message: 'Oi', context }),
    ).rejects.toMatchObject({ code: 'coach.conversation_not_found' });
    await expect(
      handlers['coach:delete-conversation']({ profileId: ana.id, conversationId: id }),
    ).rejects.toMatchObject({ code: 'coach.conversation_not_found' });

    await handlers['coach:delete-conversation']({ profileId: lucas.id, conversationId: id });
    expect(await handlers['coach:conversations']({ profileId: lucas.id })).toEqual([]);
    const rows = await db.selectFrom('coach_messages').select('deleted_at').execute();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.deleted_at !== null)).toBe(true);
  });
});

describe('coach summaries (README §21.5)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  const setup = async (available = true) => {
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] });
    const app = await createTestApp(
      fixedClock('2026-11-27T12:00:00.000Z', '2026-11-27'),
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      { ...coach, available },
    );
    dispose = app.dispose;
    const lucas = await app.handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await app.handlers['profiles:create']({ ...person, name: 'Ana' });
    if (available) {
      await app.handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
      await app.handlers['coach:save-key']({ profileId: lucas.id, apiKey: KEY });
      await app.handlers['coach:set-model']({ profileId: lucas.id, model: 'gpt-x' });
    }
    return { ...app, coach, lucas, ana };
  };

  it('starts a summary conversation with its own instructions and usage purpose', async () => {
    const { handlers, lucas, coach } = await setup();
    const result = await handlers['coach:summary']({
      profileId: lucas.id,
      period: 'month',
      context: month,
    });
    if (!result.ok) throw new Error('expected a summary');
    expect(result.conversation).toMatchObject({
      kind: 'summary',
      title: 'Resumo do mês · 29/10 a 27/11',
    });
    expect(result.conversation.messages[0]).toMatchObject({
      role: 'user',
      content: 'Faça o resumo do meu mês.',
      sent: { promptVersion: 'coach.summary@1', context: month, earlierMessages: 0 },
    });
    expect(coach.state.chats[0]?.instructions).toContain('O que faltou registrar');
    expect(coach.state.chats[0]?.messages[0]?.content).toContain(JSON.stringify(month));
    const usage = await handlers['coach:usage']({ profileId: lucas.id });
    expect(usage.entries[0]).toMatchObject({
      purpose: 'summary',
      promptVersion: 'coach.summary@1',
      ok: true,
    });

    // A question can follow the summary; it goes with the chat instructions.
    const next = await handlers['coach:send']({
      profileId: lucas.id,
      conversationId: result.conversation.id,
      message: 'E o peso?',
      context: month,
    });
    if (!next.ok) throw new Error('expected an answer');
    expect(next.conversation.kind).toBe('summary');
    expect(next.conversation.messages[2]?.sent?.promptVersion).toBe('coach.chat@1');
    expect(coach.state.chats[1]?.instructions).not.toContain('O que faltou registrar');
    expect(await handlers['coach:conversations']({ profileId: lucas.id })).toMatchObject([
      { kind: 'summary' },
    ]);
  });

  it('refuses a context that does not cover the period, and sends nothing', async () => {
    const { handlers, lucas, coach } = await setup();
    await expect(
      handlers['coach:summary']({ profileId: lucas.id, period: 'week', context: month }),
    ).rejects.toMatchObject({ code: 'coach.summary_period' });
    expect(coach.state.chats).toHaveLength(0);
  });

  it('keeps nothing but the usage row when the call fails', async () => {
    const { handlers, lucas, coach } = await setup();
    coach.state.answer = { ok: false, error: 'network' };
    expect(
      await handlers['coach:summary']({ profileId: lucas.id, period: 'week', context }),
    ).toEqual({ ok: false, error: 'network' });
    expect(await handlers['coach:conversations']({ profileId: lucas.id })).toEqual([]);
    const usage = await handlers['coach:usage']({ profileId: lucas.id });
    expect(usage.entries[0]).toMatchObject({ purpose: 'summary', ok: false, error: 'network' });
  });

  it('isolates profiles and stays off while the Coach is hidden (README §6.1)', async () => {
    const { handlers, lucas, ana } = await setup();
    await handlers['coach:summary']({ profileId: lucas.id, period: 'week', context });
    expect(await handlers['coach:conversations']({ profileId: ana.id })).toEqual([]);
    await expect(
      handlers['coach:summary']({ profileId: ana.id, period: 'week', context }),
    ).rejects.toMatchObject({ code: 'coach.disabled' });
    await dispose();

    const hidden = await setup(false);
    await expect(
      hidden.handlers['coach:summary']({ profileId: hidden.lucas.id, period: 'week', context }),
    ).rejects.toMatchObject({ code: 'coach.unavailable' });
    expect(hidden.coach.state.chats).toHaveLength(0);
  });
});

describe('OpenAI chat (README §21.3)', () => {
  const reply = (status: number, body: unknown) => async () =>
    new Response(JSON.stringify(body), { status });
  const request = {
    apiKey: KEY,
    model: 'gpt-x',
    instructions: 'Seja breve.',
    messages: [{ role: 'user' as const, content: 'Oi' }],
  };

  it('posts to the Responses API without storing the conversation', async () => {
    let seen: { url: string; body: unknown; auth: string | undefined } | null = null;
    const provider = new OpenAIProvider(async (url, init) => {
      const headers = init.headers as Record<string, string>;
      seen = { url, body: JSON.parse(String(init.body)), auth: headers.Authorization };
      return reply(200, {
        output: [
          { type: 'reasoning', content: [] },
          { type: 'message', content: [{ type: 'output_text', text: ' Olá! ' }] },
        ],
        usage: { input_tokens: 50, output_tokens: 5 },
      })();
    });
    expect(await provider.chat(request)).toEqual({
      ok: true,
      text: 'Olá!',
      inputTokens: 50,
      outputTokens: 5,
    });
    expect(seen).toMatchObject({
      url: 'https://api.openai.com/v1/responses',
      auth: `Bearer ${KEY}`,
      body: { model: 'gpt-x', instructions: 'Seja breve.', input: request.messages, store: false },
    });
  });

  it('asks for a strict structured answer when the request has a format', async () => {
    let body: unknown = null;
    const provider = new OpenAIProvider(async (_url, init) => {
      body = JSON.parse(String(init.body));
      return reply(200, {
        output: [{ type: 'message', content: [{ type: 'output_text', text: '{}' }] }],
      })();
    });
    const schema = { type: 'object', properties: {}, additionalProperties: false };
    await provider.chat({ ...request, format: { name: 'pick', schema } });
    expect(body).toMatchObject({
      text: { format: { type: 'json_schema', name: 'pick', strict: true, schema } },
    });
  });

  it('turns failures and empty answers into stable codes', async () => {
    expect(await new OpenAIProvider(reply(429, {})).chat(request)).toEqual({
      ok: false,
      error: 'rate_limited',
    });
    expect(await new OpenAIProvider(reply(200, { output: [] })).chat(request)).toEqual({
      ok: false,
      error: 'provider_error',
    });
    const offline = new OpenAIProvider(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await offline.chat(request)).toEqual({ ok: false, error: 'network' });
  });
});
