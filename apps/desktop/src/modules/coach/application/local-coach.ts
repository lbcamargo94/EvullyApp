import {
  coachContextSchema,
  type AskCoachQuestionInput,
  type CoachContext,
  type CoachSendResult,
  type RequestCoachCheckInInput,
} from '@evully/contracts';
import {
  COACH_CHECKIN_DAYS,
  COACH_CHECKIN_QUESTION,
  COACH_CHECKIN_VERSION,
  COACH_QUESTION_DAYS,
  COACH_QUESTIONS,
  COACH_QUESTIONS_VERSION,
  coachCheckIn,
  coachCheckInText,
  coachCheckInTitle,
  coachQuestionAnswer,
  LOCAL_COACH_MODEL,
  ValidationError,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import { GetCoachConversation } from './chat-coach';
import type { CoachDeps } from './manage-coach';

/**
 * The local Coach's weekly check-in (README §21.6): versioned rules over the
 * figures of the last 7 days, on the computer. No consent, key or network is
 * needed, and nothing enters the usage log, which counts provider calls. The
 * check-in is a conversation that keeps the figures it read, like "ver o que
 * foi enviado".
 */
export class RequestCoachCheckIn {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: RequestCoachCheckInInput): Promise<CoachSendResult> {
    await new GetProfile(this.deps.profiles).execute({ id: input.profileId });
    const context = coachContextSchema.parse(input.context);
    if (context.days !== COACH_CHECKIN_DAYS) {
      throw new ValidationError('coach.checkin_period', 'The check-in covers the last 7 days');
    }
    return saveLocalAnswer(this.deps, input.profileId, {
      kind: 'checkin',
      title: coachCheckInTitle(context.ranges.current),
      question: COACH_CHECKIN_QUESTION,
      version: COACH_CHECKIN_VERSION,
      context,
      answer: coachCheckInText(coachCheckIn(context)),
    });
  }
}

/**
 * A ready-made question of the local Coach (README §21.6): fixed rules over
 * one module of the last 30 days, on the computer, in place of the free
 * chat. Saved like the check-in, with the figures it read.
 */
export class AskCoachQuestion {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: AskCoachQuestionInput): Promise<CoachSendResult> {
    await new GetProfile(this.deps.profiles).execute({ id: input.profileId });
    const context = coachContextSchema.parse(input.context);
    const question = COACH_QUESTIONS[input.question];
    if (context.days !== COACH_QUESTION_DAYS || context[question.module] === undefined) {
      throw new ValidationError(
        'coach.question_context',
        'The question reads its module over 30 days',
      );
    }
    return saveLocalAnswer(this.deps, input.profileId, {
      kind: 'question',
      title: question.text,
      question: question.text,
      version: COACH_QUESTIONS_VERSION,
      context,
      answer: coachQuestionAnswer(input.question, context),
    });
  }
}

/** A new conversation with the request, the figures read and the local answer. */
export async function saveLocalAnswer(
  deps: CoachDeps,
  profileId: string,
  local: {
    kind: 'checkin' | 'question' | 'proposal';
    title: string;
    question: string;
    version: string;
    context: CoachContext;
    answer: string;
  },
  /** Runs once the answer is saved, such as to keep a proposal on it. */
  onSaved?: (conversationId: string, answerId: string) => Promise<void>,
): Promise<CoachSendResult> {
  const at = deps.clock.nowIso();
  const conversationId = deps.ids.next();
  // Ids are time-ordered: the question first, then the answer.
  const questionId = deps.ids.next();
  const answerId = deps.ids.next();
  await deps.conversations.append(profileId, {
    conversationId,
    newConversation: { title: local.title, kind: local.kind },
    at,
    messages: [
      {
        id: questionId,
        role: 'user',
        content: local.question,
        promptVersion: local.version,
        contextJson: JSON.stringify(local.context),
        earlierMessages: 0,
        model: null,
        inputTokens: null,
        outputTokens: null,
        createdAt: at,
      },
      {
        id: answerId,
        role: 'assistant',
        content: local.answer,
        promptVersion: null,
        contextJson: null,
        earlierMessages: null,
        model: LOCAL_COACH_MODEL,
        inputTokens: null,
        outputTokens: null,
        createdAt: at,
      },
    ],
  });
  await onSaved?.(conversationId, answerId);
  const conversation = await new GetCoachConversation(deps).execute({ profileId, conversationId });
  return { ok: true, conversation };
}
