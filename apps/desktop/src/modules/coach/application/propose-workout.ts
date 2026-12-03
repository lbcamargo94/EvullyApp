import {
  coachContextSchema,
  coachWorkoutAnswerSchema,
  type CoachConversationInput,
  type CoachSendResult,
  type CoachWorkoutChange,
  type CoachWorkoutProposal,
  type DecideCoachWorkoutProposalInput,
  type RequestCoachWorkoutProposalInput,
} from '@evully/contracts';
import {
  COACH_WORKOUT_INSTRUCTIONS,
  COACH_WORKOUT_PROMPT_VERSION,
  COACH_WORKOUT_QUESTION,
  coachItemUnchanged,
  coachPlanSnapshot,
  coachWorkoutFormat,
  coachWorkoutOptions,
  coachWorkoutRequest,
  coachWorkoutTitle,
  ConflictError,
  normalizePrescription,
  NotFoundError,
  pickCoachWorkout,
  ValidationError,
  isLocalProposalVersion,
  type CoachPlanItemState,
  type CoachWorkoutChoice,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { WorkoutPlanRecord } from '../../workouts/ports/workout-plan-repository';
import type { CoachWorkoutProposalRecord } from '../ports/coach-ports';
import { exchange } from './chat-coach';
import { enabledProfile, type CoachDeps } from './manage-coach';

const planNotFound = () => new NotFoundError('workout_plan.not_found', 'Plan not found');

/** Each plan exercise as it is now, by plan exercise id. */
function currentItems(plan: WorkoutPlanRecord | null): Map<string, CoachPlanItemState> {
  const items = new Map<string, CoachPlanItemState>();
  for (const day of plan?.days ?? []) {
    for (const e of day.exercises) {
      items.set(e.id, {
        exerciseId: e.exerciseId,
        exercise: e.exerciseName,
        sets: e.prescription.sets,
        minReps: e.prescription.minReps,
        maxReps: e.prescription.maxReps,
      });
    }
  }
  return items;
}

function toProposal(
  record: CoachWorkoutProposalRecord,
  plan: WorkoutPlanRecord | null,
): CoachWorkoutProposal {
  const now = currentItems(plan);
  const changed = record.proposed.some(
    (c) => !coachItemUnchanged(c.before, now.get(c.planExerciseId) ?? null),
  );
  return {
    id: record.id,
    conversationId: record.conversationId,
    messageId: record.messageId,
    status: record.status,
    planName: plan?.name ?? record.base.planName,
    proposed: record.proposed,
    applied: record.applied,
    stale: record.status === 'open' && changed,
    createdAt: record.createdAt,
    decidedAt: record.decidedAt,
  };
}

/** Parses the structured answer; null when it is not JSON or picks an option not offered. */
function readAnswer(text: string, pick: (choices: CoachWorkoutChoice[]) => void) {
  try {
    const answer = coachWorkoutAnswerSchema.parse(JSON.parse(text));
    pick(answer.changes);
    return answer.explanation;
  } catch {
    return null;
  }
}

/**
 * A workout plan proposal (README §21.5, alpha.5). The app computes the
 * options of each exercise of one active plan; the AI picks up to three
 * changes and explains. Nothing changes until the person decides.
 */
export class RequestCoachWorkoutProposal {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: RequestCoachWorkoutProposalInput): Promise<CoachSendResult> {
    const { deps } = this;
    await enabledProfile(deps, input.profileId);
    const context = coachContextSchema.parse(input.context);
    if (!context.training) {
      throw new ValidationError('coach.proposal_needs_training', 'Training must be sent');
    }
    const plan = await deps.plans.findPlan(input.profileId, input.planId);
    if (!plan || plan.status !== 'active') throw planNotFound();
    const snapshot = coachPlanSnapshot(plan);
    if (snapshot.items.length === 0) {
      throw new ValidationError('coach.plan_empty', 'The plan has no exercises');
    }
    const catalog = (await deps.exercises.list(input.profileId)).map((e) => ({
      id: e.id,
      name: e.name,
      muscleGroup: e.muscleGroup,
    }));
    const options = coachWorkoutOptions(snapshot, catalog);
    const picked: { changes: CoachWorkoutChange[] } = { changes: [] };

    return exchange(deps, {
      profileId: input.profileId,
      conversationId: null,
      question: COACH_WORKOUT_QUESTION,
      request: coachWorkoutRequest(snapshot, options),
      context,
      purpose: 'proposal',
      instructions: COACH_WORKOUT_INSTRUCTIONS,
      promptVersion: COACH_WORKOUT_PROMPT_VERSION,
      newConversation: { title: coachWorkoutTitle(deps.clock.today()), kind: 'proposal' },
      format: coachWorkoutFormat(options),
      interpret: (text) =>
        readAnswer(text, (choices) => {
          picked.changes = pickCoachWorkout(snapshot, options, choices);
        }),
      onSaved: async (conversationId, messageId) => {
        // "Keep the plan as it is": the answer is saved, with nothing to decide.
        if (picked.changes.length === 0) return;
        await deps.workoutProposals.insert({
          id: deps.ids.next(),
          profileId: input.profileId,
          conversationId,
          messageId,
          promptVersion: COACH_WORKOUT_PROMPT_VERSION,
          planId: plan.id,
          base: snapshot,
          options,
          proposed: picked.changes,
          status: 'open',
          applied: null,
          createdAt: deps.clock.nowIso(),
          decidedAt: null,
        });
      },
    });
  }
}

/** The workout proposals of a conversation, oldest first. */
export class ListCoachWorkoutProposals {
  constructor(private readonly deps: CoachDeps) {}

  async execute({
    profileId,
    conversationId,
  }: CoachConversationInput): Promise<CoachWorkoutProposal[]> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    const records = await this.deps.workoutProposals.listByConversation(profileId, conversationId);
    return Promise.all(
      records.map(async (r) => toProposal(r, await this.deps.plans.findPlan(profileId, r.planId))),
    );
  }
}

/**
 * Applies the changes through the plan rules (README §10.3): the sets and
 * the rep range go through `normalizePrescription`, a swap keeps the
 * prescription. An exercise removed from the plan, or a swap for an exercise
 * no longer in the catalog, is skipped; only what was applied is returned.
 */
async function applyChanges(
  deps: CoachDeps,
  profileId: string,
  planId: string,
  changes: readonly CoachWorkoutChange[],
): Promise<CoachWorkoutChange[]> {
  const plan = await deps.plans.findPlan(profileId, planId);
  const items = new Map(plan?.days.flatMap((d) => d.exercises.map((e) => [e.id, e] as const)));
  const catalog = new Set((await deps.exercises.list(profileId)).map((e) => e.id));
  const now = deps.clock.nowIso();
  const applied: CoachWorkoutChange[] = [];
  for (const change of changes) {
    const item = items.get(change.planExerciseId);
    const swaps = change.after.exerciseId !== change.before.exerciseId;
    if (!item || (swaps && !catalog.has(change.after.exerciseId))) continue;
    const reps = item.prescription.targetType === 'reps';
    const prescription = normalizePrescription({
      ...item.prescription,
      sets: change.after.sets,
      ...(reps ? { minReps: change.after.minReps, maxReps: change.after.maxReps } : {}),
    });
    await deps.plans.updatePlanExercise(profileId, item.id, prescription, now);
    if (swaps)
      await deps.plans.replacePlanExercise(profileId, item.id, change.after.exerciseId, now);
    applied.push(change);
  }
  return applied;
}

/**
 * "Aceitar", "Editar" (keep only some changes) or "Rejeitar" (README
 * §21.2). The decision is written once; the proposal keeps what was applied.
 */
export class DecideCoachWorkoutProposal {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, proposalId, decision }: DecideCoachWorkoutProposalInput) {
    const { deps } = this;
    await new GetProfile(deps.profiles).execute({ id: profileId });
    const proposal = await deps.workoutProposals.get(profileId, proposalId);
    if (!proposal) throw new NotFoundError('coach.proposal_not_found', 'Proposal not found');
    // A rule's proposal needs no AI (README §21.6); the AI's still needs the Coach on.
    if (!isLocalProposalVersion(proposal.promptVersion)) await enabledProfile(deps, profileId);
    if (proposal.status !== 'open') {
      throw new ConflictError('coach.proposal_decided', 'The proposal was already decided');
    }
    const decidedAt = deps.clock.nowIso();
    if (decision.action === 'reject') {
      await deps.workoutProposals.decide(profileId, proposalId, {
        status: 'rejected',
        applied: null,
        decidedAt,
      });
    } else {
      const edited = decision.action === 'edit';
      const chosen = edited
        ? proposal.proposed.filter((c) => decision.keep.includes(c.planExerciseId))
        : proposal.proposed;
      if (chosen.length === 0) {
        throw new ValidationError('coach.proposal_option', 'Keep at least one change');
      }
      await deps.workoutProposals.decide(profileId, proposalId, {
        status: edited ? 'edited' : 'accepted',
        applied: await applyChanges(deps, profileId, proposal.planId, chosen),
        decidedAt,
      });
    }
    const saved = await deps.workoutProposals.get(profileId, proposalId);
    if (!saved) throw new NotFoundError('coach.proposal_not_found', 'Proposal not found');
    return toProposal(saved, await deps.plans.findPlan(profileId, saved.planId));
  }
}
