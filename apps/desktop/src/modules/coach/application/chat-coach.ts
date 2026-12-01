import {
  coachContextSchema,
  type CoachContext,
  type CoachConversation,
  type CoachConversationInput,
  type CoachConversationSummary,
  type CoachError,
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
import type {
  CoachChatRequest,
  CoachChatResult,
  CoachExchange,
  CoachMessageRecord,
} from '../ports/coach-ports';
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

/** One call to the provider: a question, a summary or a proposal. */
export interface CoachTurn {
  profileId: string;
  /** Null starts a new conversation. */
  conversationId: string | null;
  /** What is saved and shown as the person's message. */
  question: string;
  /** What goes to the provider after the context, when more than the question. */
  request?: string;
  context: CoachContext;
  purpose: Exclude<CoachPurpose, 'connection_test'>;
  instructions: string;
  promptVersion: string;
  newConversation: NonNullable<CoachExchange['newConversation']>;
  /** Structured output asked of the provider. */
  format?: CoachChatRequest['format'];
  /** Turns the answer into the text saved; null when it is not as asked. */
  interpret?: (text: string) => string | null;
  /** Runs after the exchange is saved, with the answer's message id. */
  onSaved?: (conversationId: string, answerId: string) => Promise<void>;
}

/** The answer as it will be saved, or why nothing is saved. */
type Outcome =
  { saved: string; text: CoachChatResult & { ok: true } } | { saved: null; error: CoachError };

function outcomeOf(answer: CoachChatResult, turn: CoachTurn): Outcome {
  if (!answer.ok) return { saved: null, error: answer.error };
  const saved = turn.interpret ? turn.interpret(answer.text) : answer.text;
  return saved === null ? { saved: null, error: 'provider_error' } : { saved, text: answer };
}

/** Every call enters the usage log, failed or not (README §21.4). */
async function recordUsage(
  deps: CoachDeps,
  turn: CoachTurn,
  model: string,
  answer: CoachChatResult,
  outcome: Outcome,
  at: string,
) {
  await deps.usage.insert({
    id: deps.ids.next(),
    profileId: turn.profileId,
    provider: deps.provider.id,
    model,
    purpose: turn.purpose,
    promptVersion: turn.promptVersion,
    inputTokens: answer.ok ? answer.inputTokens : null,
    outputTokens: answer.ok ? answer.outputTokens : null,
    ok: outcome.saved !== null,
    error: outcome.saved === null ? outcome.error : null,
    createdAt: at,
  });
}

/** The question with exactly what was sent, and the answer, written together. */
function exchangeMessages(
  turn: CoachTurn,
  ids: { question: string; answer: string },
  sent: { contextJson: string; earlierMessages: number; askedAt: string },
  answer: { content: string; model: string; result: CoachChatResult & { ok: true }; at: string },
): CoachExchange['messages'] {
  return [
    {
      id: ids.question,
      role: 'user',
      content: turn.question,
      promptVersion: turn.promptVersion,
      contextJson: sent.contextJson,
      earlierMessages: sent.earlierMessages,
      model: null,
      inputTokens: null,
      outputTokens: null,
      createdAt: sent.askedAt,
    },
    {
      id: ids.answer,
      role: 'assistant',
      content: answer.content,
      promptVersion: null,
      contextJson: null,
      earlierMessages: null,
      model: answer.model,
      inputTokens: answer.result.inputTokens,
      outputTokens: answer.result.outputTokens,
      createdAt: answer.at,
    },
  ];
}

/**
 * The shared path of the chat, the summaries and the proposals (README
 * §21.5). The context is checked again against the strict schema, so nothing
 * outside it (an exam, a note) can leave. Only a successful answer is saved,
 * with the question and exactly what was sent.
 */
export async function exchange(deps: CoachDeps, turn: CoachTurn): Promise<CoachSendResult> {
  const current = await enabledProfile(deps, turn.profileId);
  const context = coachContextSchema.parse(turn.context);
  const earlier = turn.conversationId
    ? (await conversationOf(deps, turn.profileId, turn.conversationId)).messages
    : [];
  const model = current.model;
  if (!model) return { ok: false, error: 'no_model' };
  const apiKey = await deps.secrets.read(turn.profileId);
  if (!apiKey) return { ok: false, error: 'no_key' };

  const contextJson = JSON.stringify(context);
  const history = coachHistory(earlier);
  const askedAt = deps.clock.nowIso();
  const answer = await deps.provider.chat({
    apiKey,
    model,
    instructions: turn.instructions,
    messages: [
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: coachUserMessage(contextJson, turn.request ?? turn.question) },
    ],
    ...(turn.format ? { format: turn.format } : {}),
  });
  const answeredAt = deps.clock.nowIso();
  const outcome = outcomeOf(answer, turn);
  await recordUsage(deps, turn, model, answer, outcome, answeredAt);
  if (outcome.saved === null) return { ok: false, error: outcome.error };

  const conversationId = turn.conversationId ?? deps.ids.next();
  const ids = { question: deps.ids.next(), answer: deps.ids.next() };
  await deps.conversations.append(turn.profileId, {
    conversationId,
    newConversation: turn.conversationId ? null : turn.newConversation,
    at: answeredAt,
    messages: exchangeMessages(
      turn,
      ids,
      { contextJson, earlierMessages: history.length, askedAt },
      { content: outcome.saved, model, result: outcome.text, at: answeredAt },
    ),
  });
  await turn.onSaved?.(conversationId, ids.answer);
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
