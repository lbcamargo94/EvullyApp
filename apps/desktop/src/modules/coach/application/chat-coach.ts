import {
  coachContextSchema,
  type CoachContext,
  type CoachConversation,
  type CoachConversationInput,
  type CoachConversationSummary,
  type CoachMessage,
  type CoachPurpose,
  type CoachSendResult,
  type RequestCoachSummaryInput,
  type SendCoachMessageInput,
} from '@evully/contracts';
import {
  COACH_CHAT_INSTRUCTIONS,
  COACH_CHAT_PROMPT_VERSION,
  COACH_SUMMARY_DAYS,
  COACH_SUMMARY_INSTRUCTIONS,
  COACH_SUMMARY_PROMPT_VERSION,
  coachConversationTitle,
  coachHistory,
  coachSummaryQuestion,
  coachSummaryTitle,
  coachUserMessage,
  NotFoundError,
  ValidationError,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { CoachExchange, CoachMessageRecord } from '../ports/coach-ports';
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

/** One call to the provider: a question, or the request of a summary. */
interface CoachTurn {
  profileId: string;
  /** Null starts a new conversation. */
  conversationId: string | null;
  question: string;
  context: CoachContext;
  purpose: Extract<CoachPurpose, 'chat' | 'summary'>;
  instructions: string;
  promptVersion: string;
  newConversation: NonNullable<CoachExchange['newConversation']>;
}

/**
 * The shared path of the chat and the summaries (README §21.5). The context
 * is checked again against the strict schema, so nothing outside it (an exam,
 * a note) can leave. Only a successful answer is saved, with the question and
 * exactly what was sent; every call, failed or not, enters the usage log.
 */
async function exchange(deps: CoachDeps, turn: CoachTurn): Promise<CoachSendResult> {
  const current = await enabledProfile(deps, turn.profileId);
  const context = coachContextSchema.parse(turn.context);
  const earlier = turn.conversationId
    ? (await conversationOf(deps, turn.profileId, turn.conversationId)).messages
    : [];
  if (!current.model) return { ok: false, error: 'no_model' };
  const apiKey = await deps.secrets.read(turn.profileId);
  if (!apiKey) return { ok: false, error: 'no_key' };

  const contextJson = JSON.stringify(context);
  const history = coachHistory(earlier);
  const askedAt = deps.clock.nowIso();
  const answer = await deps.provider.chat({
    apiKey,
    model: current.model,
    instructions: turn.instructions,
    messages: [
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: coachUserMessage(contextJson, turn.question) },
    ],
  });
  const answeredAt = deps.clock.nowIso();
  await deps.usage.insert({
    id: deps.ids.next(),
    profileId: turn.profileId,
    provider: current.provider,
    model: current.model,
    purpose: turn.purpose,
    promptVersion: turn.promptVersion,
    inputTokens: answer.ok ? answer.inputTokens : null,
    outputTokens: answer.ok ? answer.outputTokens : null,
    ok: answer.ok,
    error: answer.ok ? null : answer.error,
    createdAt: answeredAt,
  });
  if (!answer.ok) return { ok: false, error: answer.error };

  const conversationId = turn.conversationId ?? deps.ids.next();
  await deps.conversations.append(turn.profileId, {
    conversationId,
    newConversation: turn.conversationId ? null : turn.newConversation,
    at: answeredAt,
    messages: [
      {
        id: deps.ids.next(),
        role: 'user',
        content: turn.question,
        promptVersion: turn.promptVersion,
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
  return { ok: true, conversation: await conversationOf(deps, turn.profileId, conversationId) };
}

/** Sends one question with the chosen context (README §21.5). */
export class SendCoachMessage {
  constructor(private readonly deps: CoachDeps) {}

  execute(input: SendCoachMessageInput): Promise<CoachSendResult> {
    return exchange(this.deps, {
      profileId: input.profileId,
      conversationId: input.conversationId,
      question: input.message,
      context: input.context,
      purpose: 'chat',
      instructions: COACH_CHAT_INSTRUCTIONS,
      promptVersion: COACH_CHAT_PROMPT_VERSION,
      newConversation: { title: coachConversationTitle(input.message), kind: 'chat' },
    });
  }
}

/**
 * Weekly or monthly summary, only when the person asks (README §21.5): a new
 * conversation that starts with the summary request, with its own fixed
 * instructions. The context must cover the period's days.
 */
export class RequestCoachSummary {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: RequestCoachSummaryInput): Promise<CoachSendResult> {
    await enabledProfile(this.deps, input.profileId);
    const context = coachContextSchema.parse(input.context);
    if (context.days !== COACH_SUMMARY_DAYS[input.period]) {
      throw new ValidationError('coach.summary_period', 'The context does not cover the period');
    }
    return exchange(this.deps, {
      profileId: input.profileId,
      conversationId: null,
      question: coachSummaryQuestion(input.period),
      context,
      purpose: 'summary',
      instructions: COACH_SUMMARY_INSTRUCTIONS,
      promptVersion: COACH_SUMMARY_PROMPT_VERSION,
      newConversation: {
        title: coachSummaryTitle(input.period, context.ranges.current),
        kind: 'summary',
      },
    });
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
