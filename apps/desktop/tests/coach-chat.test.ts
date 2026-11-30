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
