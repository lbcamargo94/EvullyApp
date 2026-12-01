import { ValidationError } from '../errors';

/**
 * Nutrition target proposals of the Coach (README §21.5, alpha.4). The app
 * computes a few fixed options from the target in force; the AI only picks
 * one of each by id and explains why (README §22: nutrition numbers are
 * deterministic). "Editar" lets the person change anything before saving.
 */

/** Calorie changes offered, in kcal, around the target in force. */
export const COACH_CALORIE_STEPS = [-300, -200, -100, 0, 100, 200, 300] as const;
/** Protein offered, in g per kg of the average weight of the context. */
export const COACH_PROTEIN_PER_KG = [1.6, 2, 2.2] as const;

const MAX_CALORIES = 10_000;
const MAX_PROTEIN = 1000;

export interface CoachTargetOption {
  /** Stable id the AI answers with, such as "minus_200" or "per_kg_2_0". */
  id: string;
  value: number;
}

export interface CoachTargetOptions {
  calories: CoachTargetOption[];
  protein: CoachTargetOption[];
}

const stepId = (step: number) =>
  step === 0 ? 'keep' : `${step < 0 ? 'minus' : 'plus'}_${Math.abs(step)}`;
const perKgId = (perKg: number) => `per_kg_${perKg.toFixed(1).replace('.', '_')}`;

/**
 * The options of a proposal: the calorie steps that stay above zero and
 * within the limits, and the protein per kg when the context has an average
 * weight. "keep" is always an option of both.
 */
export function coachTargetOptions(
  current: { caloriesKcal: number; proteinG: number },
  averageWeightKg: number | null,
): CoachTargetOptions {
  const calories = COACH_CALORIE_STEPS.map((step) => ({
    id: stepId(step),
    value: current.caloriesKcal + step,
  })).filter((o) => o.value > 0 && o.value <= MAX_CALORIES);
  const perKg =
    averageWeightKg !== null && averageWeightKg > 0
      ? COACH_PROTEIN_PER_KG.map((g) => ({
          id: perKgId(g),
          value: Math.round(g * averageWeightKg),
        })).filter((o) => o.value <= MAX_PROTEIN)
      : [];
  return { calories, protein: [{ id: 'keep', value: current.proteinG }, ...perKg] };
}

export interface CoachTargetChoice {
  calories: string;
  protein: string;
}

/** The values of the chosen options; an id outside the options is refused. */
export function pickCoachTarget(
  options: CoachTargetOptions,
  choice: CoachTargetChoice,
): { caloriesKcal: number; proteinG: number } {
  const calories = options.calories.find((o) => o.id === choice.calories);
  const protein = options.protein.find((o) => o.id === choice.protein);
  if (!calories || !protein) {
    throw new ValidationError(
      'coach.proposal_option',
      'The answer chose an option that is not offered',
    );
  }
  return { caloriesKcal: calories.value, proteinG: protein.value };
}

/**
 * Structured output asked of the provider: one option id of each list and
 * the explanation. Strict, so nothing else comes back.
 */
export function coachProposalFormat(options: CoachTargetOptions) {
  return {
    name: 'nutrition_target_proposal',
    schema: {
      type: 'object',
      properties: {
        calories: { type: 'string', enum: options.calories.map((o) => o.id) },
        protein: { type: 'string', enum: options.protein.map((o) => o.id) },
        explanation: { type: 'string' },
      },
      required: ['calories', 'protein', 'explanation'],
      additionalProperties: false,
    },
  };
}

/** The request stored as the person's message of a proposal. */
export const COACH_PROPOSAL_QUESTION = 'Proponha uma meta nutricional.';

/** What goes after the question: the target in force and the options, as JSON. */
export function coachProposalRequest(
  current: { caloriesKcal: number; proteinG: number },
  options: CoachTargetOptions,
): string {
  return `${COACH_PROPOSAL_QUESTION}\n\nMeta atual e opções (JSON):\n${JSON.stringify({ current, options })}`;
}

/** Title of a proposal conversation, such as "Proposta de meta · 01/12". */
export function coachProposalTitle(today: string): string {
  return `Proposta de meta · ${today.slice(8, 10)}/${today.slice(5, 7)}`;
}

/** The reason saved on the target an accepted proposal creates (README §22). */
export function coachProposalReason(edited: boolean): string {
  return edited ? 'Proposta do Evully Coach, editada' : 'Proposta do Evully Coach';
}
