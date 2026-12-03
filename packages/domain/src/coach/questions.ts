import type { Objective } from '../tracking/types';
import type { CoachContextDraft, CoachModule } from './context';
import { formatWhole, hoursOf, kgOf, rangeOf, signedKg } from './phrases';

/**
 * Ready-made questions of the local Coach (README §21.6), in place of the
 * free chat: each one reads fixed modules of the last 30 days, compared with
 * the 30 before them, and answers with sentence templates and the app's
 * numbers. Changing a question, a limit or a sentence makes a new version.
 */
export const COACH_QUESTIONS_VERSION = 'coach.questions@1';

/** Every question reads the last 30 days and the 30 before them. */
export const COACH_QUESTION_DAYS = 30;

export const COACH_QUESTION_IDS = [
  'pace',
  'training',
  'nutrition',
  'sleep',
  'activity',
  'habits',
] as const;
export type CoachQuestionId = (typeof COACH_QUESTION_IDS)[number];

export const COACH_QUESTIONS: Record<CoachQuestionId, { text: string; module: CoachModule }> = {
  pace: { text: 'Estou no ritmo do meu projeto?', module: 'body' },
  training: { text: 'Meu treino está evoluindo?', module: 'training' },
  nutrition: { text: 'Estou batendo as metas de alimentação?', module: 'nutrition' },
  sleep: { text: 'Como está meu sono?', module: 'sleep' },
  activity: { text: 'Estou me movimentando o suficiente?', module: 'activity' },
  habits: { text: 'Como estão meus hábitos?', module: 'habits' },
};

/** Limits of version 1. */
export const QUESTION_LIMITS = {
  /** A weekly pace under this, in kg, is a stable weight. */
  stableKgPerWeek: 0.1,
  /** A change under this share of the period before, %, is "parecido". */
  similarPercent: 5,
  /** Calories within ±10% of the target are on target (README §20.3). */
  caloriesBand: 10,
  /** Protein and sleep count as reached from this share of the target, %. */
  reachedPercent: 90,
} as const;

type Modules = 'body' | 'training' | 'nutrition' | 'sleep' | 'activity' | 'habits';
/** The draft, or the same context once main checked it with the contracts schema. */
type Context = Pick<CoachContextDraft, 'objective' | 'ranges'> & {
  [K in Modules]?: CoachContextDraft[K] | undefined;
};

const period = (context: Context) => `Nos últimos 30 dias (${rangeOf(context.ranges.current)})`;
const before = 'Nos 30 dias anteriores';

/** "subiu 12%", "caiu 8%" or "ficou parecido", against the period before. */
function versus(current: number, previous: number): string | null {
  if (previous <= 0) return null;
  const percent = Math.round(((current - previous) / previous) * 100);
  if (Math.abs(percent) < QUESTION_LIMITS.similarPercent) return 'ficou parecido';
  return `${percent > 0 ? 'subiu' : 'caiu'} ${Math.abs(percent)}%`;
}

const PACE_READING: Record<Objective, (direction: 'down' | 'up' | 'stable') => string> = {
  fat_loss: (d) =>
    d === 'down'
      ? 'Com o objetivo de perda de gordura, o peso está indo na direção esperada.'
      : 'Com o objetivo de perda de gordura, o peso não está caindo.',
  muscle_gain: (d) =>
    d === 'up'
      ? 'Com o objetivo de ganho de massa, o peso está indo na direção esperada.'
      : 'Com o objetivo de ganho de massa, o peso não está subindo.',
  maintenance: (d) =>
    d === 'stable'
      ? 'Com o objetivo de manutenção, o peso está estável.'
      : 'Com o objetivo de manutenção, o peso está mudando.',
  recomposition: () =>
    'Em recomposição, a direção do peso é só informada; as medidas ajudam a ler a mudança.',
};

function paceDirection(rate: number): 'down' | 'up' | 'stable' {
  if (Math.abs(rate) < QUESTION_LIMITS.stableKgPerWeek) return 'stable';
  return rate < 0 ? 'down' : 'up';
}

function pace(context: Context): string[] {
  const weight = context.body?.weight;
  if (!weight || weight.current.days === 0) {
    return ['Não há pesagens nos últimos 30 dias, então não dá para ler o ritmo.'];
  }
  const rate = weight.current.ratePerWeekKg;
  const change = weight.current.changeKg;
  if (rate === null || change === null) {
    return [
      `${period(context)}, há ${weight.current.days} ${weight.current.days === 1 ? 'pesagem' : 'pesagens'}, mas não dá para calcular o ritmo: a média móvel precisa de pesagens em 3 de 7 dias no começo e no fim do período.`,
    ];
  }
  const direction = paceDirection(rate);
  const moved =
    direction === 'stable'
      ? 'ficou estável'
      : `${direction === 'down' ? 'caiu' : 'subiu'} ${kgOf(change)}`;
  const lines = [
    `${period(context)}, a tendência de peso ${moved} (${signedKg(rate)} por semana).`,
  ];
  const previous = weight.previous.ratePerWeekKg;
  if (previous !== null) lines.push(`${before}, foi de ${signedKg(previous)} por semana.`);
  lines.push(
    context.objective
      ? PACE_READING[context.objective](direction)
      : 'Sem objetivo no projeto, o ritmo é só informado.',
  );
  lines.push('A faixa de ritmo do projeto, quando existe, é conferida em Recomendações.');
  return lines;
}

function training(context: Context): string[] {
  const window = context.training;
  if (!window || window.current.workouts === 0) {
    return ['Não há treinos registrados nos últimos 30 dias.'];
  }
  const { current, previous } = window;
  const lines = [
    `${period(context)}, foram ${current.workouts} ${current.workouts === 1 ? 'treino' : 'treinos'}, ${formatWhole(current.sets)} séries e ${formatWhole(current.volumeKg)} kg de volume (carga × repetições).`,
  ];
  const volume = versus(current.volumeKg, previous.volumeKg);
  lines.push(
    volume
      ? `O volume ${volume} em relação aos 30 dias anteriores (${formatWhole(previous.volumeKg)} kg).`
      : `${before}, não há volume registrado para comparar.`,
  );
  if (current.adherence && current.adherence.planned > 0) {
    lines.push(
      `${current.adherence.done} de ${current.adherence.planned} treinos planejados feitos.`,
    );
  }
  lines.push(
    current.recordCount === 0
      ? 'Nenhum recorde pessoal no período.'
      : `${current.recordCount} ${current.recordCount === 1 ? 'recorde pessoal' : 'recordes pessoais'} no período.`,
  );
  return lines;
}

function nutrition(context: Context): string[] {
  const window = context.nutrition;
  if (!window || window.current.days === 0) {
    return ['Não há alimentação registrada nos últimos 30 dias.'];
  }
  const { current, previous } = window;
  const lines = [`${period(context)}, a alimentação foi registrada em ${current.days} dias.`];
  const calories = current.calories;
  if (calories.average !== null) {
    const percent = calories.targetPercent;
    const reading =
      percent === null
        ? 'sem meta para comparar'
        : Math.abs(percent - 100) <= QUESTION_LIMITS.caloriesBand
          ? `${percent}% da meta, dentro da faixa de ±10%`
          : `${percent}% da meta, ${percent < 100 ? 'abaixo' : 'acima'} da faixa de ±10%`;
    lines.push(`Média de ${formatWhole(calories.average)} kcal por dia (${reading}).`);
  }
  const protein = current.protein;
  if (protein.average !== null) {
    const percent = protein.targetPercent;
    const reading =
      percent === null
        ? 'sem meta para comparar'
        : `${percent}% da meta, ${percent >= QUESTION_LIMITS.reachedPercent ? 'perto ou acima dela' : 'abaixo dela'}`;
    lines.push(`Média de ${formatWhole(protein.average)} g de proteína por dia (${reading}).`);
  }
  if (previous.days > 0 && previous.calories.average !== null) {
    lines.push(
      `${before}, a média foi de ${formatWhole(previous.calories.average)} kcal em ${previous.days} dias registrados.`,
    );
  }
  return lines;
}

function sleepTarget(percent: number | null): string {
  if (percent === null) return '';
  const below = percent >= QUESTION_LIMITS.reachedPercent ? '' : ', abaixo dela';
  return ` (${percent}% da meta${below})`;
}

function sleep(context: Context): string[] {
  const current = context.sleep?.current;
  const average = current?.averageMinutes ?? null;
  if (!current || current.nights === 0 || average === null) {
    return ['Não há sono registrado nos últimos 30 dias.'];
  }
  const previous = context.sleep?.previous;
  const target = sleepTarget(current.targetPercent);
  const lines = [
    `${period(context)}, ${current.nights === 1 ? 'foi 1 noite registrada' : `foram ${current.nights} noites registradas`}, com média de ${hoursOf(average)} por noite${target}.`,
  ];
  if (previous && previous.averageMinutes !== null) {
    lines.push(
      `${before}, a média foi de ${hoursOf(previous.averageMinutes)} em ${previous.nights} noites.`,
    );
  }
  return lines;
}

function activity(context: Context): string[] {
  const window = context.activity;
  if (!window) return ['Não há atividade registrada nos últimos 30 dias.'];
  const lines: string[] = [];
  const cardio = window.cardio;
  if (cardio.current.sessions > 0) {
    const target =
      cardio.current.targetPercent === null
        ? ''
        : ` (${cardio.current.targetPercent}% da meta da semana)`;
    lines.push(
      `${period(context)}, foram ${cardio.current.sessions} sessões de cardio, em média ${formatWhole(cardio.current.minutesPerWeek)} min por semana${target}.`,
    );
    const change = versus(cardio.current.minutes, cardio.previous.minutes);
    if (change) lines.push(`O tempo de cardio ${change} em relação aos 30 dias anteriores.`);
  }
  const steps = window.steps?.current;
  if (steps && steps.average !== null) {
    const atTarget =
      steps.daysAtTarget === null ? '' : `, com a meta batida em ${steps.daysAtTarget} dias`;
    lines.push(
      `Média de ${formatWhole(steps.average)} passos em ${steps.days} dias registrados${atTarget}.`,
    );
  }
  return lines.length > 0 ? lines : ['Não há atividade registrada nos últimos 30 dias.'];
}

function habits(context: Context): string[] {
  const list = context.habits ?? [];
  if (list.length === 0) return ['Não há hábitos ativos para ler.'];
  const sorted = [...list].sort((a, b) => b.current.done - a.current.done);
  return [
    `${period(context)}, dias em que cada hábito foi feito (antes: os 30 dias anteriores):`,
    ...sorted.map(
      (h) =>
        `• ${h.name}: ${h.current.done} de ${h.current.days} dias (antes: ${h.previous.done}).`,
    ),
  ];
}

const ANSWERS: Record<CoachQuestionId, (context: Context) => string[]> = {
  pace,
  training,
  nutrition,
  sleep,
  activity,
  habits,
};

/** The answer to a ready-made question, as the text saved in the conversation. */
export function coachQuestionAnswer(id: CoachQuestionId, context: Context): string {
  return ANSWERS[id](context).join('\n');
}
