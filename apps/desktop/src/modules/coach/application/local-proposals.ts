import {
  coachContextSchema,
  type CoachSendResult,
  type RequestCoachProposalInput,
  type RequestCoachWorkoutProposalInput,
} from '@evully/contracts';
import {
  COACH_LOCAL_TARGET_QUESTION,
  COACH_LOCAL_WORKOUT_QUESTION,
  COACH_TARGET_RULE_VERSION,
  COACH_WORKOUT_RULE_VERSION,
  coachLocalProposalTitle,
  coachPlanSnapshot,
  coachTargetOptions,
  coachTargetRule,
  coachWorkoutOptions,
  coachWorkoutRule,
  dailyWeights,
  effectiveAt,
  NotFoundError,
  pickCoachTarget,
  pickCoachWorkout,
  trendAt,
  ValidationError,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import { saveLocalAnswer } from './local-coach';
import type { CoachDeps } from './manage-coach';

/** Local proposals read the last 30 days, like the AI ones (README §21.5). */
const PROPOSAL_DAYS = 30;

function checkedContext(input: { context: unknown }) {
  const context = coachContextSchema.parse(input.context);
  if (context.days !== PROPOSAL_DAYS) {
    throw new ValidationError('coach.proposal_period', 'Proposals read the last 30 days');
  }
  return context;
}

/**
 * "Revisar minha meta" (README §21.6): `coach.target_rule@1` over the weight
 * trend, the days with food logged and the active project. The answer lists
 * the numbers read; a proposal is kept only when the rule changes something.
 */
export class ProposeLocalTarget {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: RequestCoachProposalInput): Promise<CoachSendResult> {
    const { deps } = this;
    const { profileId } = input;
    await new GetProfile(deps.profiles).execute({ id: profileId });
    const context = checkedContext(input);
    const today = deps.clock.today();
    const [targets, project, weighings, consumed] = await Promise.all([
      deps.targets.list(profileId),
      deps.projects.findActive(profileId),
      deps.weights.listByProfile(profileId),
      deps.foodLogs.dailyConsumed(profileId),
    ]);
    const base = effectiveAt(targets, today);
    const daily = dailyWeights(weighings);
    const band =
      project && project.weeklyRateMinKg !== null && project.weeklyRateMaxKg !== null
        ? { minKg: project.weeklyRateMinKg, maxKg: project.weeklyRateMaxKg }
        : null;
    const result = coachTargetRule(
      {
        objective: project?.objective ?? null,
        band,
        target: base,
        daily,
        loggedDays: consumed.map((d) => d.date),
      },
      today,
    );
    return saveLocalAnswer(
      deps,
      profileId,
      {
        kind: 'proposal',
        title: coachLocalProposalTitle('target', today),
        question: COACH_LOCAL_TARGET_QUESTION,
        version: COACH_TARGET_RULE_VERSION,
        context,
        answer: result.lines.join('\n'),
      },
      async (conversationId, messageId) => {
        if (result.kind !== 'change' || !base) return;
        const options = coachTargetOptions(base, trendAt(daily, today));
        const values = {
          caloriesKcal: base.caloriesKcal,
          proteinG: base.proteinG,
          carbohydrateG: base.carbohydrateG,
          fatG: base.fatG,
        };
        await deps.proposals.insert({
          id: deps.ids.next(),
          profileId,
          conversationId,
          messageId,
          promptVersion: COACH_TARGET_RULE_VERSION,
          baseTargetId: base.id,
          base: values,
          options,
          proposed: { ...values, ...pickCoachTarget(options, result.choice) },
          status: 'open',
          applied: null,
          targetId: null,
          createdAt: deps.clock.nowIso(),
          decidedAt: null,
        });
      },
    );
  }
}

/** The best load of each exercise in each finished session, by local day. */
async function sessionLoads(deps: CoachDeps, profileId: string) {
  const finished = await deps.sessions.finishedSessions(profileId);
  return finished.map((session) => ({
    date: deps.clock.isoToLocal(session.startedAt).date as string,
    dayId: session.workoutDayId,
    best: new Map(
      session.exercises
        .filter((e) => e.sets.some((s) => s.completed))
        .map((e) => [
          e.exerciseId,
          Math.max(0, ...e.sets.filter((s) => s.completed).map((s) => s.weightKg ?? 0)),
        ]),
    ),
  }));
}

/**
 * "Revisar meu plano de treino" (README §21.6): `coach.workout_rule@1` over
 * the last 4 weeks of one active plan, choosing among the same options the
 * AI would get; the person decides as with any workout proposal.
 */
export class ProposeLocalWorkout {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: RequestCoachWorkoutProposalInput): Promise<CoachSendResult> {
    const { deps } = this;
    const { profileId } = input;
    await new GetProfile(deps.profiles).execute({ id: profileId });
    const context = checkedContext(input);
    const plan = await deps.plans.findPlan(profileId, input.planId);
    if (!plan || plan.status !== 'active') {
      throw new NotFoundError('workout_plan.not_found', 'Plan not found');
    }
    const snapshot = coachPlanSnapshot(plan);
    if (snapshot.items.length === 0) {
      throw new ValidationError('coach.plan_empty', 'The plan has no exercises');
    }
    const catalog = (await deps.exercises.list(profileId)).map((e) => ({
      id: e.id,
      name: e.name,
      muscleGroup: e.muscleGroup,
    }));
    const options = coachWorkoutOptions(snapshot, catalog);
    const today = deps.clock.today();
    const result = coachWorkoutRule(
      {
        snapshot,
        options,
        planSince: deps.clock.isoToLocal(plan.createdAt).date,
        sessions: await sessionLoads(deps, profileId),
      },
      today,
    );
    return saveLocalAnswer(
      deps,
      profileId,
      {
        kind: 'proposal',
        title: coachLocalProposalTitle('workout', today),
        question: COACH_LOCAL_WORKOUT_QUESTION,
        version: COACH_WORKOUT_RULE_VERSION,
        context,
        answer: result.lines.join('\n'),
      },
      async (conversationId, messageId) => {
        if (result.kind !== 'change') return;
        const changes = pickCoachWorkout(snapshot, options, result.choice);
        if (changes.length === 0) return;
        await deps.workoutProposals.insert({
          id: deps.ids.next(),
          profileId,
          conversationId,
          messageId,
          promptVersion: COACH_WORKOUT_RULE_VERSION,
          planId: plan.id,
          base: snapshot,
          options,
          proposed: changes,
          status: 'open',
          applied: null,
          createdAt: deps.clock.nowIso(),
          decidedAt: null,
        });
      },
    );
  }
}
