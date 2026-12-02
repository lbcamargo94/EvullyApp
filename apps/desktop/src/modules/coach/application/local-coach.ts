import {
  coachContextSchema,
  type CoachSendResult,
  type RequestCoachCheckInInput,
} from '@evully/contracts';
import {
  COACH_CHECKIN_DAYS,
  COACH_CHECKIN_QUESTION,
  COACH_CHECKIN_VERSION,
  coachCheckIn,
  coachCheckInText,
  coachCheckInTitle,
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
    const content = coachCheckInText(coachCheckIn(context));
    const at = this.deps.clock.nowIso();
    const conversationId = this.deps.ids.next();
    await this.deps.conversations.append(input.profileId, {
      conversationId,
      newConversation: { title: coachCheckInTitle(context.ranges.current), kind: 'checkin' },
      at,
      messages: [
        {
          id: this.deps.ids.next(),
          role: 'user',
          content: COACH_CHECKIN_QUESTION,
          promptVersion: COACH_CHECKIN_VERSION,
          contextJson: JSON.stringify(context),
          earlierMessages: 0,
          model: null,
          inputTokens: null,
          outputTokens: null,
          createdAt: at,
        },
        {
          id: this.deps.ids.next(),
          role: 'assistant',
          content,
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
    const conversation = await new GetCoachConversation(this.deps).execute({
      profileId: input.profileId,
      conversationId,
    });
    return { ok: true, conversation };
  }
}
