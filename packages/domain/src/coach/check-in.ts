import type { CoachContextDraft } from './context';

/**
 * The weekly check-in of the local Coach (README §21.6): no AI, no network.
 * Fixed, versioned rules read the figures of "Comparar períodos" (§20.1) for
 * the last 7 days and fill three lists with sentence templates. Changing a
 * limit or a sentence makes a new version.
 */
export const COACH_CHECKIN_VERSION = 'coach.checkin@1';

/** Marks the answers written on the computer, where an AI answer has its model. */
export const LOCAL_COACH_MODEL = 'local';

/** The check-in covers the last 7 days, compared with the 7 before them. */
export const COACH_CHECKIN_DAYS = 7;

/** Limits of version 1. */
export const CHECKIN_LIMITS = {
  /** Fewer days than this with a record means "faltou registrar". */
  minDays: 4,
  /** Moving-average change under this, in kg, is a stable weight. */
  stableKg: 0.1,
  /** Calories within ±10% of the target are on target (README §20.3). */
  caloriesBand: 10,
  /** Protein, sleep and cardio count from this share of the target, %. */
  reachedPercent: 90,
  /** Days at the steps target, of 7, to count as good. */
  stepsDays: 5,
  /** Days done, of 7, for a habit to count as good; this many or fewer is attention. */
  habitGood: 5,
  habitLow: 2,
} as const;

export interface CheckInItem {
  /** Stable id of the rule that wrote it, such as `weight` or `habit:Água`. */
  key: string;
  text: string;
}

export interface CoachCheckIn {
  version: typeof COACH_CHECKIN_VERSION;
  good: CheckInItem[];
  attention: CheckInItem[];
  missing: CheckInItem[];
}

type Lists = Omit<CoachCheckIn, 'version'>;
type Modules = 'body' | 'training' | 'nutrition' | 'sleep' | 'activity' | 'habits';
/** The draft, or the same context once main checked it with the contracts schema. */
type Context = Pick<CoachContextDraft, 'objective'> & {
  [K in Modules]?: CoachContextDraft[K] | undefined;
};

const one = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const kg = (value: number) => `${one.format(Math.abs(value))} kg`;
const days = (n: number) => `${n} de ${COACH_CHECKIN_DAYS} dias`;
const hours = (minutes: number) => {
  const rounded = Math.round(minutes);
  return `${Math.floor(rounded / 60)}h${String(rounded % 60).padStart(2, '0')}`;
};

function weight(context: Context, lists: Lists) {
  if (!context.body) return;
  const window = context.body.weight?.current;
  if (!window || window.days === 0) {
    lists.missing.push({ key: 'weight', text: 'Nenhuma pesagem nos últimos 7 dias.' });
    return;
  }
  if (window.changeKg === null) return;
  const { list, text } = weightReading(window.changeKg, context.objective);
  lists[list].push({ key: 'weight', text });
}

/** A stable or moving trend, good when it goes the way the objective asks. */
function weightReading(
  change: number,
  objective: Context['objective'],
): { list: 'good' | 'attention'; text: string } {
  const wanted = WANTED_DIRECTION[objective ?? 'none'];
  if (Math.abs(change) < CHECKIN_LIMITS.stableKg) {
    return {
      list: wanted === null ? 'good' : 'attention',
      text: 'Peso estável na semana (tendência).',
    };
  }
  const direction = change < 0 ? 'down' : 'up';
  return {
    list: wanted === null || wanted === direction ? 'good' : 'attention',
    text: `A tendência de peso ${direction === 'down' ? 'caiu' : 'subiu'} ${kg(change)} na semana.`,
  };
}

/** The direction of the weight each objective asks for; null when either is fine. */
const WANTED_DIRECTION: Record<string, 'down' | 'up' | null> = {
  fat_loss: 'down',
  muscle_gain: 'up',
  maintenance: null,
  recomposition: null,
  none: null,
};

function nutrition(context: Context, lists: Lists) {
  const window = context.nutrition?.current;
  if (!window) return;
  if (window.days < CHECKIN_LIMITS.minDays) {
    lists.missing.push({
      key: 'nutrition',
      text: `Alimentação registrada em ${days(window.days)}.`,
    });
    if (window.days === 0) return;
  }
  const calories = window.calories.targetPercent;
  if (calories !== null) {
    const within = Math.abs(calories - 100) <= CHECKIN_LIMITS.caloriesBand;
    (within ? lists.good : lists.attention).push({
      key: 'calories',
      text: within
        ? `Calorias dentro da meta (${calories}% da meta).`
        : `Calorias ${calories < 100 ? 'abaixo' : 'acima'} da meta (${calories}% da meta).`,
    });
  }
  const protein = window.protein.targetPercent;
  if (protein !== null) {
    const reached = protein >= CHECKIN_LIMITS.reachedPercent;
    (reached ? lists.good : lists.attention).push({
      key: 'protein',
      text: reached
        ? `Proteína perto ou acima da meta (${protein}% da meta).`
        : `Proteína abaixo da meta (${protein}% da meta).`,
    });
  }
}

function training(context: Context, lists: Lists) {
  const window = context.training?.current;
  if (!window) return;
  const adherence = window.adherence;
  if (adherence && adherence.planned > 0) {
    const done = adherence.done >= adherence.planned;
    (done ? lists.good : lists.attention).push({
      key: 'training',
      text: `${adherence.done} de ${adherence.planned} treinos planejados feitos.`,
    });
  } else if (window.workouts === 0) {
    lists.missing.push({ key: 'training', text: 'Nenhum treino registrado nos últimos 7 dias.' });
  } else {
    lists.good.push({
      key: 'training',
      text: `${window.workouts} ${window.workouts === 1 ? 'treino registrado' : 'treinos registrados'}.`,
    });
  }
  if (window.recordCount > 0) {
    lists.good.push({
      key: 'records',
      text: `${window.recordCount} ${window.recordCount === 1 ? 'recorde pessoal' : 'recordes pessoais'} na semana.`,
    });
  }
}

function sleep(context: Context, lists: Lists) {
  const window = context.sleep?.current;
  if (!window) return;
  if (window.nights < CHECKIN_LIMITS.minDays) {
    lists.missing.push({
      key: 'sleep',
      text: `Sono registrado em ${window.nights} de ${COACH_CHECKIN_DAYS} noites.`,
    });
    if (window.nights === 0) return;
  }
  if (window.targetPercent === null || window.averageMinutes === null) return;
  const reached = window.targetPercent >= CHECKIN_LIMITS.reachedPercent;
  (reached ? lists.good : lists.attention).push({
    key: 'sleep-target',
    text: `Média de ${hours(window.averageMinutes)} de sono por noite (${window.targetPercent}% da meta).`,
  });
}

function activity(context: Context, lists: Lists) {
  const cardio = context.activity?.cardio.current;
  if (cardio && cardio.targetPercent !== null) {
    const reached = cardio.targetPercent >= 100;
    (reached ? lists.good : lists.attention).push({
      key: 'cardio',
      text: `${whole.format(cardio.minutes)} min de cardio (${cardio.targetPercent}% da meta da semana).`,
    });
  }
  const steps = context.activity?.steps?.current;
  if (!steps) return;
  if (steps.days < CHECKIN_LIMITS.minDays) {
    lists.missing.push({ key: 'steps', text: `Passos registrados em ${days(steps.days)}.` });
    return;
  }
  if (steps.daysAtTarget === null) return;
  const good = steps.daysAtTarget >= CHECKIN_LIMITS.stepsDays;
  (good ? lists.good : lists.attention).push({
    key: 'steps',
    text: `Meta de passos batida em ${days(steps.daysAtTarget)}.`,
  });
}

function habits(context: Context, lists: Lists) {
  for (const habit of context.habits ?? []) {
    const done = habit.current.done;
    const key = `habit:${habit.name}`;
    if (done >= CHECKIN_LIMITS.habitGood) {
      lists.good.push({ key, text: `${habit.name}: ${days(done)}.` });
    } else if (done <= CHECKIN_LIMITS.habitLow) {
      lists.attention.push({ key, text: `${habit.name}: ${days(done)}.` });
    }
  }
}

const RULES = [weight, nutrition, training, sleep, activity, habits];

/**
 * The check-in of a 7-day context. Only the modules present are read; a
 * module without records goes to "O que faltou registrar".
 */
export function coachCheckIn(context: Context): CoachCheckIn {
  const lists: Lists = { good: [], attention: [], missing: [] };
  for (const rule of RULES) rule(context, lists);
  return { version: COACH_CHECKIN_VERSION, ...lists };
}

const SECTIONS: readonly { list: keyof Lists; title: string }[] = [
  { list: 'good', title: 'O que foi bem' },
  { list: 'attention', title: 'O que merece atenção' },
  { list: 'missing', title: 'O que faltou registrar' },
];

/** The check-in as the text saved in the conversation. */
export function coachCheckInText(checkIn: CoachCheckIn): string {
  return SECTIONS.map(({ list, title }) => {
    const items = checkIn[list];
    const body =
      items.length === 0 ? 'Nada a destacar.' : items.map((i) => `• ${i.text}`).join('\n');
    return `${title}\n${body}`;
  }).join('\n\n');
}

/** The request saved as the person's message of a check-in. */
export const COACH_CHECKIN_QUESTION = 'Faça o check-in da minha semana.';

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Title of a check-in, such as "Check-in da semana · 24/11 a 30/11". */
export function coachCheckInTitle(range: { from: string; to: string }): string {
  return `Check-in da semana · ${dayMonth(range.from)} a ${dayMonth(range.to)}`;
}
