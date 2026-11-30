import {
  coachContextSchema,
  type CoachConversation,
  type CoachConversationInput,
  type CoachConversationSummary,
  type CoachMessage,
  type CoachSendResult,
  type SendCoachMessageInput,
} from '@evully/contracts';
import {
  COACH_CHAT_INSTRUCTIONS,
  COACH_CHAT_PROMPT_VERSION,
  coachConversationTitle,
  coachHistory,
  coachUserMessage,
  NotFoundError,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { CoachMessageRecord } from '../ports/coach-ports';
import { enabledProfile, type CoachDeps } from './manage-coach';

const notFound = () => new NotFoundError('coach.conversation_not_found', 'Conversation not found');

function toMessage(record: CoachMessageRecord): CoachMessage {
  const sent =
    record.contextJson !== null && record.promptVersion !== null
      ? {
          promptVersion: record.promptVersion,
          context: coachContextSchema.parse(JSON.parse(record.contextJson)),
          earlierMessages: record.earlierMessages ?? 0,
        }
      : null;
  return {
    id: record.id,
    role: record.role,
    content: record.content,
    sent,
    model: record.model,
    inputTokens: record.inputTokens,
    outputTokens: record.outputTokens,
    createdAt: record.createdAt,
  };
}

async function conversationOf(
  deps: CoachDeps,
  profileId: string,
  conversationId: string,
): Promise<CoachConversation> {
  const found = await deps.conversations.get(profileId, conversationId);
  if (!found) throw notFound();
  return { ...found, messages: found.messages.map(toMessage) };
}

/**
 * Sends one question with the chosen context (README §21.5). The context is
 * checked again against the strict schema, so nothing outside it (an exam, a
 * note) can leave. Only a successful answer is saved, with the question and
 * exactly what was sent; every call, failed or not, enters the usage log.
 */
export class SendCoachMessage {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: SendCoachMessageInput): Promise<CoachSendResult> {
    const { deps } = this;
    const current = await enabledProfile(deps, input.profileId);
    const context = coachContextSchema.parse(input.context);
    const earlier = input.conversationId
      ? (await conversationOf(deps, input.profileId, input.conversationId)).messages
      : [];
    if (!current.model) return { ok: false, error: 'no_model' };
    const apiKey = await deps.secrets.read(input.profileId);
    if (!apiKey) return { ok: false, error: 'no_key' };

    const contextJson = JSON.stringify(context);
    const history = coachHistory(earlier);
    const askedAt = deps.clock.nowIso();
    const answer = await deps.provider.chat({
      apiKey,
      model: current.model,
      instructions: COACH_CHAT_INSTRUCTIONS,
      messages: [
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: coachUserMessage(contextJson, input.message) },
      ],
    });
    const answeredAt = deps.clock.nowIso();
    await deps.usage.insert({
      id: deps.ids.next(),
      profileId: input.profileId,
      provider: current.provider,
      model: current.model,
      purpose: 'chat',
      promptVersion: COACH_CHAT_PROMPT_VERSION,
      inputTokens: answer.ok ? answer.inputTokens : null,
      outputTokens: answer.ok ? answer.outputTokens : null,
      ok: answer.ok,
      error: answer.ok ? null : answer.error,
      createdAt: answeredAt,
    });
    if (!answer.ok) return { ok: false, error: answer.error };

    const conversationId = input.conversationId ?? deps.ids.next();
    await deps.conversations.append(input.profileId, {
      conversationId,
      newConversation: input.conversationId
        ? null
        : { title: coachConversationTitle(input.message) },
      at: answeredAt,
      messages: [
        {
          id: deps.ids.next(),
          role: 'user',
          content: input.message,
          promptVersion: COACH_CHAT_PROMPT_VERSION,
          contextJson,
          earlierMessages: history.length,
          model: null,
          inputTokens: null,
          outputTokens: null,
          createdAt: askedAt,
        },
        {
          id: deps.ids.next(),
          role: 'assistant',
          content: answer.text,
          promptVersion: null,
          contextJson: null,
          earlierMessages: null,
          model: current.model,
          inputTokens: answer.inputTokens,
          outputTokens: answer.outputTokens,
          createdAt: answeredAt,
        },
      ],
    });
    return { ok: true, conversation: await conversationOf(deps, input.profileId, conversationId) };
  }
}

export class ListCoachConversations {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<CoachConversationSummary[]> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    return this.deps.conversations.list(profileId);
  }
}

export class GetCoachConversation {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, conversationId }: CoachConversationInput): Promise<CoachConversation> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    return conversationOf(this.deps, profileId, conversationId);
  }
}

/** Soft delete after the screen's confirmation (README §6.4). */
export class DeleteCoachConversation {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, conversationId }: CoachConversationInput): Promise<null> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    if (!(await this.deps.conversations.get(profileId, conversationId))) throw notFound();
    await this.deps.conversations.softDelete(profileId, conversationId, this.deps.clock.nowIso());
    return null;
  }
}
