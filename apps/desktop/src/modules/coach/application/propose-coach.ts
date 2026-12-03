import {
  coachContextSchema,
  coachProposalAnswerSchema,
  type CoachConversationInput,
  type CoachProposal,
  type CoachSendResult,
  type CoachTargetValues,
  type DecideCoachProposalInput,
  type RequestCoachProposalInput,
} from '@evully/contracts';
import {
  COACH_PROPOSAL_INSTRUCTIONS,
  COACH_PROPOSAL_PROMPT_VERSION,
  COACH_PROPOSAL_QUESTION,
  coachProposalFormat,
  coachProposalReason,
  coachProposalRequest,
  coachProposalTitle,
  coachTargetOptions,
  ConflictError,
  effectiveAt,
  normalizeNutritionTarget,
  NotFoundError,
  pickCoachTarget,
  ValidationError,
  isLocalProposalVersion,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { CoachProposalRecord } from '../ports/coach-ports';
import { exchange } from './chat-coach';
import { enabledProfile, type CoachDeps } from './manage-coach';

async function currentTarget(deps: CoachDeps, profileId: string) {
  return effectiveAt(await deps.targets.list(profileId), deps.clock.today());
}

const targetValues = (t: CoachTargetValues): CoachTargetValues => ({
  caloriesKcal: t.caloriesKcal,
  proteinG: t.proteinG,
  carbohydrateG: t.carbohydrateG,
  fatG: t.fatG,
});

function toProposal(record: CoachProposalRecord, currentTargetId: string | null): CoachProposal {
  return {
    id: record.id,
    conversationId: record.conversationId,
    messageId: record.messageId,
    status: record.status,
    base: record.base,
    options: record.options,
    proposed: record.proposed,
    applied: record.applied,
    stale: record.status === 'open' && currentTargetId !== record.baseTargetId,
    createdAt: record.createdAt,
    decidedAt: record.decidedAt,
  };
}

/** Parses the structured answer; null when it is not JSON or picks an option not offered. */
function readAnswer(text: string, pick: (choice: { calories: string; protein: string }) => void) {
  try {
    const answer = coachProposalAnswerSchema.parse(JSON.parse(text));
    pick(answer);
    return answer.explanation;
  } catch {
    return null;
  }
}

/**
 * A nutrition target proposal (README §21.5, alpha.4). The app computes the
 * options from the target in force; the AI picks one of each and explains.
 * Nothing changes until the person accepts, edits or rejects it.
 */
export class RequestCoachProposal {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: RequestCoachProposalInput): Promise<CoachSendResult> {
    const { deps } = this;
    await enabledProfile(deps, input.profileId);
    const context = coachContextSchema.parse(input.context);
    if (!context.nutrition) {
      throw new ValidationError('coach.proposal_needs_nutrition', 'Nutrition must be sent');
    }
    const base = await currentTarget(deps, input.profileId);
    if (!base) throw new ValidationError('coach.no_target', 'The profile has no target');
    const options = coachTargetOptions(base, context.body?.weight?.current.averageKg ?? null);
    const picked: { values: { caloriesKcal: number; proteinG: number } | null } = { values: null };

    return exchange(deps, {
      profileId: input.profileId,
      conversationId: null,
      question: COACH_PROPOSAL_QUESTION,
      request: coachProposalRequest(base, options),
      context,
      purpose: 'proposal',
      instructions: COACH_PROPOSAL_INSTRUCTIONS,
      promptVersion: COACH_PROPOSAL_PROMPT_VERSION,
      newConversation: { title: coachProposalTitle(deps.clock.today()), kind: 'proposal' },
      format: coachProposalFormat(options),
      interpret: (text) =>
        readAnswer(text, (choice) => {
          picked.values = pickCoachTarget(options, choice);
        }),
      onSaved: async (conversationId, messageId) => {
        const chosen = picked.values;
        if (!chosen) return;
        await deps.proposals.insert({
          id: deps.ids.next(),
          profileId: input.profileId,
          conversationId,
          messageId,
          promptVersion: COACH_PROPOSAL_PROMPT_VERSION,
          baseTargetId: base.id,
          base: targetValues(base),
          options,
          proposed: { ...targetValues(base), ...chosen },
          status: 'open',
          applied: null,
          targetId: null,
          createdAt: deps.clock.nowIso(),
          decidedAt: null,
        });
      },
    });
  }
}

/** The proposals of a conversation, oldest first. */
export class ListCoachProposals {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, conversationId }: CoachConversationInput): Promise<CoachProposal[]> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    const [records, current] = await Promise.all([
      this.deps.proposals.listByConversation(profileId, conversationId),
      currentTarget(this.deps, profileId),
    ]);
    return records.map((r) => toProposal(r, current?.id ?? null));
  }
}

/**
 * "Aceitar", "Editar" or "Rejeitar" (README §21.2). Accepting or editing
 * saves a new target from today on through the normal rules (§9.6), with
 * source 'coach' and a reason; the decision is written once.
 */
export class DecideCoachProposal {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, proposalId, decision }: DecideCoachProposalInput) {
    const { deps } = this;
    await new GetProfile(deps.profiles).execute({ id: profileId });
    const proposal = await deps.proposals.get(profileId, proposalId);
    if (!proposal) throw new NotFoundError('coach.proposal_not_found', 'Proposal not found');
    // A rule's proposal needs no AI (README §21.6); the AI's still needs the Coach on.
    if (!isLocalProposalVersion(proposal.promptVersion)) await enabledProfile(deps, profileId);
    if (proposal.status !== 'open') {
      throw new ConflictError('coach.proposal_decided', 'The proposal was already decided');
    }
    const decidedAt = deps.clock.nowIso();
    const current = await currentTarget(deps, profileId);
    if (decision.action === 'reject') {
      await deps.proposals.decide(profileId, proposalId, {
        status: 'rejected',
        applied: null,
        targetId: null,
        decidedAt,
      });
    } else {
      const edited = decision.action === 'edit';
      const values = normalizeNutritionTarget({
        ...(edited ? decision.values : proposal.proposed),
        waterMl: current?.waterMl ?? null,
      });
      const targetId = deps.ids.next();
      await deps.targets.insert({
        id: targetId,
        profileId,
        effectiveFrom: deps.clock.today(),
        ...values,
        source: 'coach',
        reason: coachProposalReason(edited),
        createdAt: decidedAt,
      });
      await deps.proposals.decide(profileId, proposalId, {
        status: edited ? 'edited' : 'accepted',
        applied: targetValues(values),
        targetId,
        decidedAt,
      });
    }
    const saved = await deps.proposals.get(profileId, proposalId);
    if (!saved) throw new NotFoundError('coach.proposal_not_found', 'Proposal not found');
    return toProposal(saved, (await currentTarget(deps, profileId))?.id ?? null);
  }
}
