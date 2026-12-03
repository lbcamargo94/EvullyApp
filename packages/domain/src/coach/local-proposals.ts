import { addDaysToLocalDate, daysBetween, type LocalDate } from '../local-date';
import type { Objective } from '../tracking/types';
import type { DailyWeight } from '../weights/weight-stats';
import { trendAt } from '../weights/weight-stats';
import { kgOf, signedKg } from './phrases';
import type { CoachTargetChoice } from './proposals';
import {
  COACH_MAX_CHANGES,
  type CoachItemOptions,
  type CoachPlanSnapshot,
  type CoachWorkoutChoice,
} from './workout-proposals';

/**
 * Proposals of the local Coach (README §21.6), without AI: fixed, versioned
 * rules choose among the same options the AI would get (README §21.5) and
 * explain the choice with the app's numbers. The person accepts, edits or
 * rejects, as with any proposal; nothing changes on its own.
 */
export const COACH_TARGET_RULE_VERSION = 'coach.target_rule@1';
export const COACH_WORKOUT_RULE_VERSION = 'coach.workout_rule@1';

/** Questions saved as the person's message of a local proposal. */
export const COACH_LOCAL_TARGET_QUESTION = 'Revise minha meta nutricional.';
export const COACH_LOCAL_WORKOUT_QUESTION = 'Revise meu plano de treino.';

/** True for a proposal written by a local rule, not by the AI. */
export const isLocalProposalVersion = (version: string) =>
  version === COACH_TARGET_RULE_VERSION || version === COACH_WORKOUT_RULE_VERSION;

/** Limits of `coach.target_rule@1`. */
export const TARGET_RULE_LIMITS = {
  /** Days with consumed foods, of 7, in each of the last 2 weeks. */
  loggedDays: 5,
  loggedWeeks: 2,
  /** Weeks of moving-average trend read. */
  trendWeeks: 3,
  /** A weekly change under this, in kg, is a stable weight. */
  stableKgPerWeek: 0.1,
  /** Fastest weekly loss and gain, % of the weight, without a project band. */
  lossMaxPercent: 1,
  gainMaxPercent: 0.5,
  /** Weekly change, %, that moves a maintenance target. */
  maintenancePercent: 0.25,
  /** Protein proposed when the target is below it, g per kg of the trend. */
  proteinPerKg: 1.6,
} as const;

export interface TargetRuleInput {
  objective: Objective | null;
  /** The project's weekly pace band, kg (negative is a loss). */
  band: { minKg: number; maxKg: number } | null;
  target: { caloriesKcal: number; proteinG: number } | null;
  /** Weight of each day with a weighing, oldest first. */
  daily: readonly DailyWeight[];
  /** Days with consumed foods. */
  loggedDays: readonly string[];
}

export type LocalRuleResult<Choice> =
  | { kind: 'blocked'; lines: string[] }
  | { kind: 'keep'; lines: string[] }
  | { kind: 'change'; choice: Choice; lines: string[] };

const one = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
/** Percent with sign, such as "−0,54%". */
const percentOf = (value: number) =>
  `${value < 0 ? '−' : value > 0 ? '+' : ''}${one.format(Math.abs(value))}%`;

function loggedInWeek(days: readonly string[], today: LocalDate, week: number): number {
  return days.filter((d) => {
    const age = daysBetween(d as LocalDate, today);
    return age >= week * 7 && age < (week + 1) * 7;
  }).length;
}

/** The trend today and 1, 2 and 3 weeks ago; null if any of them is missing. */
function weeklyTrends(daily: readonly DailyWeight[], today: LocalDate): number[] | null {
  const trends = Array.from({ length: TARGET_RULE_LIMITS.trendWeeks + 1 }, (_, k) =>
    trendAt(daily, addDaysToLocalDate(today, -7 * k)),
  );
  return trends.every((t) => t !== null) ? (trends as number[]) : null;
}

function targetBlockers(input: TargetRuleInput, today: LocalDate): string[] {
  const lines: string[] = [];
  if (!input.target) lines.push('Não há meta nutricional em vigor.');
  if (!input.objective) lines.push('Não há projeto ativo com objetivo.');
  for (let week = 0; week < TARGET_RULE_LIMITS.loggedWeeks; week++) {
    const logged = loggedInWeek(input.loggedDays, today, week);
    if (logged < TARGET_RULE_LIMITS.loggedDays) {
      lines.push(
        `Calorias registradas em ${logged} de 7 dias ${week === 0 ? 'na última semana' : 'na semana anterior'} (o mínimo é ${TARGET_RULE_LIMITS.loggedDays}).`,
      );
    }
  }
  if (!weeklyTrends(input.daily, today)) {
    lines.push(
      'Falta a tendência de peso das últimas 3 semanas (pesagens em pelo menos 3 de cada 7 dias).',
    );
  }
  return lines;
}

interface Pace {
  ratePerWeek: number;
  percentPerWeek: number;
  band: TargetRuleInput['band'];
}

type CaloriesStep = 'minus_100' | 'plus_100' | 'keep';

const bandText = (band: NonNullable<TargetRuleInput['band']>) =>
  `${signedKg(band.minKg)} a ${signedKg(band.maxKg)} por semana`;

function lossStep({ ratePerWeek, percentPerWeek, band }: Pace): [CaloriesStep, string] {
  if (ratePerWeek > -TARGET_RULE_LIMITS.stableKgPerWeek) {
    return ['minus_100', 'Para perda de gordura, o peso não caiu nas últimas 3 semanas.'];
  }
  if (band && ratePerWeek < band.minKg) {
    return ['plus_100', `O peso caiu mais rápido que a faixa do projeto (${bandText(band)}).`];
  }
  if (!band && percentPerWeek < -TARGET_RULE_LIMITS.lossMaxPercent) {
    return ['plus_100', 'O peso caiu mais de 1% por semana.'];
  }
  return ['keep', 'O peso está caindo dentro do ritmo esperado.'];
}

function gainStep({ ratePerWeek, percentPerWeek, band }: Pace): [CaloriesStep, string] {
  if (ratePerWeek < TARGET_RULE_LIMITS.stableKgPerWeek) {
    return ['plus_100', 'Para ganho de massa, o peso não subiu nas últimas 3 semanas.'];
  }
  if (band && ratePerWeek > band.maxKg) {
    return ['minus_100', `O peso subiu mais rápido que a faixa do projeto (${bandText(band)}).`];
  }
  if (!band && percentPerWeek > TARGET_RULE_LIMITS.gainMaxPercent) {
    return ['minus_100', 'O peso subiu mais de 0,5% por semana.'];
  }
  return ['keep', 'O peso está subindo dentro do ritmo esperado.'];
}

function maintenanceStep({ percentPerWeek }: Pace): [CaloriesStep, string] {
  const limit = TARGET_RULE_LIMITS.maintenancePercent;
  if (percentPerWeek > limit)
    return ['minus_100', 'Em manutenção, o peso subiu mais de 0,25% por semana.'];
  if (percentPerWeek < -limit)
    return ['plus_100', 'Em manutenção, o peso caiu mais de 0,25% por semana.'];
  return ['keep', 'Em manutenção, o peso está estável.'];
}

const STEPS: Record<Objective, (pace: Pace) => [CaloriesStep, string]> = {
  fat_loss: lossStep,
  muscle_gain: gainStep,
  maintenance: maintenanceStep,
  recomposition: () => ['keep', 'Em recomposição, a meta de calorias não é mudada por esta regra.'],
};

const STEP_TEXT: Record<CaloriesStep, string> = {
  minus_100: 'Proposta: 100 kcal a menos por dia.',
  plus_100: 'Proposta: 100 kcal a mais por dia.',
  keep: 'Calorias: manter a meta.',
};

/**
 * `coach.target_rule@1`: calories ±100 kcal by the 3-week weight trend and
 * the objective, and protein at 1.6 g/kg when the target is below it. Every
 * precondition missing is listed; nothing is proposed without all of them.
 */
export function coachTargetRule(
  input: TargetRuleInput,
  today: LocalDate,
): LocalRuleResult<CoachTargetChoice> {
  const blockers = targetBlockers(input, today);
  const trends = weeklyTrends(input.daily, today);
  if (blockers.length > 0 || !trends || !input.target || !input.objective) {
    return { kind: 'blocked', lines: ['Ainda não dá para revisar a meta:', ...blockers] };
  }
  const [now, , , start] = trends as [number, number, number, number];
  const ratePerWeek = Math.round(((now - start) / TARGET_RULE_LIMITS.trendWeeks) * 100) / 100;
  const percentPerWeek = Math.round((ratePerWeek / start) * 10_000) / 100;
  const [calories, reading] = STEPS[input.objective]({
    ratePerWeek,
    percentPerWeek,
    band: input.band,
  });
  const proteinTarget = Math.round(TARGET_RULE_LIMITS.proteinPerKg * now);
  const protein = input.target.proteinG < proteinTarget ? 'per_kg_1_6' : 'keep';
  const lines = [
    `Tendência de peso nas últimas 3 semanas: ${kgOf(start)} para ${kgOf(now)} (${signedKg(ratePerWeek)} por semana, ${percentOf(percentPerWeek)}).`,
    reading,
    STEP_TEXT[calories],
    protein === 'keep'
      ? `Proteína: manter a meta (${input.target.proteinG} g, a partir de 1,6 g/kg).`
      : `Proposta: proteína de ${input.target.proteinG} g para ${proteinTarget} g (1,6 g por kg da tendência de ${kgOf(now)}).`,
  ];
  if (calories === 'keep' && protein === 'keep') return { kind: 'keep', lines };
  return { kind: 'change', choice: { calories, protein }, lines };
}

/** Limits of `coach.workout_rule@1`. */
export const WORKOUT_RULE_LIMITS = {
  /** Days read for each exercise. */
  windowDays: 28,
  /** Sessions of the exercise in the window to read a plateau. */
  plateauSessions: 6,
  /** The window splits in two halves of this many days. */
  halfDays: 14,
} as const;

export interface WorkoutRuleInput {
  snapshot: CoachPlanSnapshot;
  options: readonly CoachItemOptions[];
  /** Day the plan was created. */
  planSince: string;
  /**
   * Finished sessions: the day, the plan day done (null for a free workout)
   * and the best load of each exercise done, kg (0 without load).
   */
  sessions: readonly { date: string; dayId: string | null; best: ReadonlyMap<string, number> }[];
}

function bestIn(
  sessions: WorkoutRuleInput['sessions'],
  exerciseId: string,
  from: number,
  to: number,
  today: LocalDate,
) {
  let best = 0;
  for (const s of sessions) {
    const age = daysBetween(s.date as LocalDate, today);
    const load = s.best.get(exerciseId);
    if (load !== undefined && age >= from && age < to) best = Math.max(best, load);
  }
  return best;
}

function plateauChoice(
  input: WorkoutRuleInput,
  index: number,
  recent: WorkoutRuleInput['sessions'],
  today: LocalDate,
): { choice: CoachWorkoutChoice; line: string } | null {
  const item = input.snapshot.items[index];
  const options = input.options[index];
  if (!item || !options || item.prescription.targetType !== 'reps') return null;
  const done = recent.filter((s) => s.best.has(item.exerciseId)).length;
  if (done < WORKOUT_RULE_LIMITS.plateauSessions) return null;
  const half = WORKOUT_RULE_LIMITS.halfDays;
  const before = bestIn(recent, item.exerciseId, half, half * 2, today);
  const last = bestIn(recent, item.exerciseId, 0, half, today);
  if (before <= 0 || last > before) return null;
  const next = options.reps.find((r) => r.minReps > (item.prescription.minReps ?? 0));
  if (!next) return null;
  return {
    choice: { item: item.ref, sets: 'keep', reps: next.id, swap: 'keep' },
    line: `${item.exercise}: ${done} sessões em 4 semanas e a melhor carga não subiu (${kgOf(before)} antes, ${kgOf(last)} nas últimas 2 semanas). Proposta: ${next.minReps}–${next.maxReps} repetições.`,
  };
}

/**
 * An exercise skipped every time its plan day was trained in the window,
 * swapped for the first exercise of the same group not already proposed.
 */
function unusedChoice(
  input: WorkoutRuleInput,
  index: number,
  recent: WorkoutRuleInput['sessions'],
  today: LocalDate,
  taken: ReadonlySet<string>,
): { choice: CoachWorkoutChoice; line: string; swapTo: string } | null {
  const item = input.snapshot.items[index];
  const swap = input.options[index]?.swaps.find((s) => !taken.has(s.exerciseId));
  if (!item || !swap) return null;
  const planAge = daysBetween(input.planSince as LocalDate, today);
  if (planAge < WORKOUT_RULE_LIMITS.windowDays) return null;
  const dayDone = recent.filter((s) => s.dayId === item.dayId);
  if (dayDone.length === 0 || recent.some((s) => s.best.has(item.exerciseId))) return null;
  return {
    choice: { item: item.ref, sets: 'keep', reps: 'keep', swap: swap.id },
    line: `${item.exercise}: ficou de fora nas ${dayDone.length} vezes em que o treino ${item.day} foi feito em 4 semanas. Proposta: trocar por ${swap.exercise}, do mesmo grupo muscular.`,
    swapTo: swap.exerciseId,
  };
}

/**
 * `coach.workout_rule@1`, over the last 4 weeks of one active plan: an
 * exercise by repetitions done in 6 or more sessions whose best load did not
 * go up moves to the next rep range; an exercise left out every time its day
 * was trained is swapped for another of the same group, never two for the
 * same one. At most three changes, plan order.
 * Double progression stays with Recomendações (README §20.2).
 */
export function coachWorkoutRule(
  input: WorkoutRuleInput,
  today: LocalDate,
): LocalRuleResult<CoachWorkoutChoice[]> {
  const recent = input.sessions.filter((s) => {
    const age = daysBetween(s.date as LocalDate, today);
    return age >= 0 && age < WORKOUT_RULE_LIMITS.windowDays;
  });
  if (recent.length === 0) {
    return {
      kind: 'blocked',
      lines: ['Ainda não dá para revisar o plano:', 'Nenhum treino nas últimas 4 semanas.'],
    };
  }
  const picked: { choice: CoachWorkoutChoice; line: string }[] = [];
  const taken = new Set<string>();
  for (let i = 0; i < input.snapshot.items.length && picked.length < COACH_MAX_CHANGES; i++) {
    const plateau = plateauChoice(input, i, recent, today);
    const unused = plateau ? null : unusedChoice(input, i, recent, today, taken);
    if (unused) taken.add(unused.swapTo);
    const change = plateau ?? unused;
    if (change) picked.push(change);
  }
  const header = `${recent.length} ${recent.length === 1 ? 'treino' : 'treinos'} nas últimas 4 semanas (plano ${input.snapshot.planName}).`;
  if (picked.length === 0) {
    return {
      kind: 'keep',
      lines: [header, 'Nenhum exercício com a carga parada nem deixado de fora: manter o plano.'],
    };
  }
  return {
    kind: 'change',
    choice: picked.map((p) => p.choice),
    lines: [header, ...picked.map((p) => p.line)],
  };
}

/** Title of a local proposal conversation, such as "Revisão da meta · 03/12". */
export function coachLocalProposalTitle(kind: 'target' | 'workout', today: string): string {
  const day = `${today.slice(8, 10)}/${today.slice(5, 7)}`;
  return `${kind === 'target' ? 'Revisão da meta' : 'Revisão do treino'} · ${day}`;
}
