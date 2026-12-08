import { resultFlag, type HealthResultDraft } from '../health/exams';
import type { Objective } from '../tracking/types';
import type { CoachContextDraft } from './context';
import type { MicronutrientAverage } from '../nutrition/micronutrients';
import { formatOne, formatWhole, hoursOf, kgOf, signedKg } from './phrases';

/**
 * The report for the professional (README §21.6): the figures of "Comparar
 * períodos" (§20.1) for the period the person chose, against the period
 * before, with an opening page of what changed, what is off target and the
 * person's questions for the consultation. Numbers from the app only; no
 * diagnosis. Changing a section or a limit makes a new version.
 */
export const COACH_REPORT_VERSION = 'coach.report@1';

/** Periods offered, in days. */
export const COACH_REPORT_DAYS = [30, 60] as const;

/** Limits of version 1, the same as the check-in's (README §21.6). */
export const REPORT_LIMITS = {
  caloriesBand: 10,
  reachedPercent: 90,
  /** Share of the days with steps, %, at the target to count as reached. */
  stepsShare: 70,
} as const;

export interface ReportRow {
  label: string;
  current: string;
  previous: string;
}

export interface ReportSection {
  title: string;
  rows: ReportRow[];
}

export interface ReportExam {
  collectedOn: string;
  laboratory: string | null;
  /** Results in the exam. */
  total: number;
  /** Only the results outside the laboratory's range. */
  outOfRange: { name: string; value: string; range: string; flag: 'below' | 'above' }[];
}

export interface CoachReport {
  version: typeof COACH_REPORT_VERSION;
  profileName: string;
  generatedOn: string;
  objective: string;
  period: string;
  previousPeriod: string;
  changes: string[];
  offTarget: string[];
  questions: string[];
  sections: ReportSection[];
  /** Null when the person did not mark exams; `missing` when there is none. */
  exam: ReportExam | 'missing' | null;
  notice: string;
}

type Modules = 'body' | 'training' | 'nutrition' | 'sleep' | 'activity' | 'habits';
/** The context as main checked it with the contracts schema. */
type Context = Pick<CoachContextDraft, 'objective' | 'ranges' | 'days'> & {
  [K in Modules]?: CoachContextDraft[K] | undefined;
};

export interface ReportExamInput {
  collectedOn: string;
  laboratory: string | null;
  results: readonly HealthResultDraft[];
}

export interface CoachReportInput {
  profileName: string;
  today: string;
  context: Context;
  /** Newest first; null when exams were not marked. */
  exams: readonly ReportExamInput[] | null;
  questions: readonly string[];
}

const DASH = '—';
const date = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const range = (r: { from: string; to: string }) => `${date(r.from)} a ${date(r.to)}`;
const or = <T>(value: T | null | undefined, show: (v: T) => string) =>
  value === null || value === undefined ? DASH : show(value);
const percent = (p: number | null) => (p === null ? '' : ` (${p}% da meta)`);
const number = (n: number) => formatWhole(n);

const OBJECTIVES: Record<Objective, string> = {
  fat_loss: 'Perda de gordura',
  muscle_gain: 'Ganho de massa',
  recomposition: 'Recomposição',
  maintenance: 'Manutenção',
};

function bodySection(body: NonNullable<Context['body']>): ReportSection {
  const w = body.weight;
  const rows: ReportRow[] = [
    {
      label: 'Pesagens',
      current: or(w?.current.days, number),
      previous: or(w?.previous.days, number),
    },
    {
      label: 'Peso médio',
      current: or(w?.current.averageKg, kgOf),
      previous: or(w?.previous.averageKg, kgOf),
    },
    {
      label: 'Tendência no fim do período',
      current: or(w?.current.trendKg, kgOf),
      previous: or(w?.previous.trendKg, kgOf),
    },
    {
      label: 'Ritmo por semana',
      current: or(w?.current.ratePerWeekKg, signedKg),
      previous: or(w?.previous.ratePerWeekKg, signedKg),
    },
  ];
  for (const m of body.measurements) {
    rows.push({
      label: `${m.name} (última)`,
      current: or(m.current.latestCm, (v) => `${number(v)} cm`),
      previous: or(m.previous.latestCm, (v) => `${number(v)} cm`),
    });
  }
  return { title: 'Corpo', rows };
}

function trainingSection(training: NonNullable<Context['training']>): ReportSection {
  const { current: c, previous: p } = training;
  const adherence = (w: typeof c) =>
    w.adherence ? `${w.adherence.done} de ${w.adherence.planned}` : DASH;
  return {
    title: 'Treino',
    rows: [
      { label: 'Treinos', current: number(c.workouts), previous: number(p.workouts) },
      { label: 'Planejados feitos', current: adherence(c), previous: adherence(p) },
      { label: 'Séries', current: number(c.sets), previous: number(p.sets) },
      {
        label: 'Volume (carga × repetições)',
        current: `${number(c.volumeKg)} kg`,
        previous: `${number(p.volumeKg)} kg`,
      },
      {
        label: 'Recordes pessoais',
        current: number(c.recordCount),
        previous: number(p.recordCount),
      },
    ],
  };
}

/** Micronutrients in the report (README §9.10), with their units. */
const REPORT_MICRONUTRIENTS = [
  ['fiber', 'Fibra', 'g'],
  ['sodium', 'Sódio', 'mg'],
  ['calcium', 'Cálcio', 'mg'],
  ['iron', 'Ferro', 'mg'],
  ['potassium', 'Potássio', 'mg'],
] as const;

/** "2,4 g", with "(incompleto)" when some food eaten had no data. */
function micronutrientCell(
  list: readonly MicronutrientAverage[],
  key: MicronutrientAverage['key'],
  unit: string,
) {
  const item = list.find((m) => m.key === key);
  const value = or(item?.average, (v) => `${v >= 100 ? number(v) : formatOne(v)} ${unit}`);
  return item?.incomplete && item.average !== null ? `${value} (incompleto)` : value;
}

function nutritionSection(nutrition: NonNullable<Context['nutrition']>): ReportSection {
  const { current: c, previous: p } = nutrition;
  const amount = (unit: string) => (t: { average: number | null; targetPercent: number | null }) =>
    or(t.average, (v) => `${number(v)} ${unit}${percent(t.targetPercent)}`);
  return {
    title: 'Alimentação (média por dia registrado)',
    rows: [
      { label: 'Dias registrados', current: number(c.days), previous: number(p.days) },
      {
        label: 'Calorias',
        current: amount('kcal')(c.calories),
        previous: amount('kcal')(p.calories),
      },
      { label: 'Proteína', current: amount('g')(c.protein), previous: amount('g')(p.protein) },
      {
        label: 'Carboidratos',
        current: amount('g')(c.carbohydrate),
        previous: amount('g')(p.carbohydrate),
      },
      { label: 'Gorduras', current: amount('g')(c.fat), previous: amount('g')(p.fat) },
      ...REPORT_MICRONUTRIENTS.map(([key, label, unit]) => ({
        label,
        current: micronutrientCell(c.micronutrients, key, unit),
        previous: micronutrientCell(p.micronutrients, key, unit),
      })),
    ],
  };
}

function sleepSection(sleep: NonNullable<Context['sleep']>): ReportSection {
  const night = (w: typeof sleep.current) =>
    or(w.averageMinutes, (v) => `${hoursOf(v)}${percent(w.targetPercent)}`);
  return {
    title: 'Sono',
    rows: [
      {
        label: 'Noites registradas',
        current: number(sleep.current.nights),
        previous: number(sleep.previous.nights),
      },
      { label: 'Média por noite', current: night(sleep.current), previous: night(sleep.previous) },
    ],
  };
}

function activitySection(activity: NonNullable<Context['activity']>): ReportSection {
  const cardio = (w: typeof activity.cardio.current) =>
    `${number(w.minutesPerWeek)} min${w.targetPercent === null ? '' : ` (${w.targetPercent}% da meta)`}`;
  const rows: ReportRow[] = [
    {
      label: 'Cardio por semana',
      current: cardio(activity.cardio.current),
      previous: cardio(activity.cardio.previous),
    },
  ];
  const steps = activity.steps;
  if (steps) {
    const avg = (w: typeof steps.current) => or(w.average, (v) => `${number(v)} em ${w.days} dias`);
    rows.push({
      label: 'Passos por dia',
      current: avg(steps.current),
      previous: avg(steps.previous),
    });
  }
  return { title: 'Atividade', rows };
}

function habitsSection(habits: NonNullable<Context['habits']>): ReportSection {
  return {
    title: 'Hábitos (dias feitos)',
    rows: habits.map((h) => ({
      label: h.name,
      current: `${h.current.done} de ${h.current.days}`,
      previous: `${h.previous.done} de ${h.previous.days}`,
    })),
  };
}

function sections(context: Context): ReportSection[] {
  const list: ReportSection[] = [];
  if (context.body) list.push(bodySection(context.body));
  if (context.training) list.push(trainingSection(context.training));
  if (context.nutrition) list.push(nutritionSection(context.nutrition));
  if (context.sleep) list.push(sleepSection(context.sleep));
  if (context.activity) list.push(activitySection(context.activity));
  if (context.habits && context.habits.length > 0) list.push(habitsSection(context.habits));
  return list;
}

function bodyChanges(context: Context): string[] {
  const w = context.body?.weight?.current;
  if (!w || w.changeKg === null || w.ratePerWeekKg === null) return [];
  const moved =
    Math.abs(w.changeKg) < 0.1
      ? 'ficou estável'
      : `${w.changeKg < 0 ? 'caiu' : 'subiu'} ${kgOf(w.changeKg)}`;
  return [`Tendência de peso ${moved} no período (${signedKg(w.ratePerWeekKg)} por semana).`];
}

function routineChanges(context: Context): string[] {
  const lines: string[] = [];
  const t = context.training;
  if (t && t.current.workouts > 0) {
    lines.push(`Treinos: ${t.current.workouts} no período (antes: ${t.previous.workouts}).`);
  }
  const n = context.nutrition;
  if (n && n.current.calories.average !== null) {
    lines.push(
      `Calorias médias: ${number(n.current.calories.average)} kcal por dia (antes: ${or(n.previous.calories.average, number)}).`,
    );
  }
  const s = context.sleep;
  if (s && s.current.averageMinutes !== null) {
    lines.push(
      `Sono médio: ${hoursOf(s.current.averageMinutes)} por noite (antes: ${or(s.previous.averageMinutes, hoursOf)}).`,
    );
  }
  return lines;
}

function nutritionOff(context: Context): string[] {
  const c = context.nutrition?.current;
  if (!c) return [];
  const lines: string[] = [];
  const kcal = c.calories.targetPercent;
  if (kcal !== null && Math.abs(kcal - 100) > REPORT_LIMITS.caloriesBand) {
    lines.push(`Calorias médias em ${kcal}% da meta (fora da faixa de ±10%).`);
  }
  const protein = c.protein.targetPercent;
  if (protein !== null && protein < REPORT_LIMITS.reachedPercent) {
    lines.push(`Proteína média em ${protein}% da meta.`);
  }
  return lines;
}

function trainingOff(context: Context): string[] {
  const adherence = context.training?.current.adherence;
  return adherence && adherence.done < adherence.planned
    ? [`${adherence.done} de ${adherence.planned} treinos planejados feitos.`]
    : [];
}

function sleepOff(context: Context): string[] {
  const sleep = context.sleep?.current.targetPercent ?? null;
  return sleep !== null && sleep < REPORT_LIMITS.reachedPercent
    ? [`Sono médio em ${sleep}% da meta.`]
    : [];
}

function activityOff(context: Context): string[] {
  const lines: string[] = [];
  const cardio = context.activity?.cardio.current.targetPercent ?? null;
  if (cardio !== null && cardio < 100) lines.push(`Cardio em ${cardio}% da meta da semana.`);
  const steps = context.activity?.steps?.current;
  if (!steps || steps.daysAtTarget === null || steps.days === 0) return lines;
  if ((steps.daysAtTarget / steps.days) * 100 < REPORT_LIMITS.stepsShare) {
    lines.push(`Meta de passos batida em ${steps.daysAtTarget} de ${steps.days} dias registrados.`);
  }
  return lines;
}

const routineOff = (context: Context) => [
  ...trainingOff(context),
  ...sleepOff(context),
  ...activityOff(context),
];

function referenceOf(r: HealthResultDraft): string {
  if (r.referenceMin !== null && r.referenceMax !== null) {
    return `${number(r.referenceMin)} a ${number(r.referenceMax)} ${r.unit}`;
  }
  if (r.referenceMin !== null) return `a partir de ${number(r.referenceMin)} ${r.unit}`;
  if (r.referenceMax !== null) return `até ${number(r.referenceMax)} ${r.unit}`;
  return r.referenceText ?? DASH;
}

function examOf(exams: readonly ReportExamInput[] | null): CoachReport['exam'] {
  if (exams === null) return null;
  const [latest] = exams;
  if (!latest) return 'missing';
  const outOfRange = latest.results.flatMap((r) => {
    const flag = resultFlag(r);
    return flag === 'below' || flag === 'above'
      ? [
          {
            name: r.analyteName,
            value: `${number(r.value)} ${r.unit}`,
            range: referenceOf(r),
            flag,
          },
        ]
      : [];
  });
  return {
    collectedOn: date(latest.collectedOn),
    laboratory: latest.laboratory,
    total: latest.results.length,
    outOfRange,
  };
}

/** The report of a checked context; only the modules present become sections. */
export function buildCoachReport(input: CoachReportInput): CoachReport {
  const { context } = input;
  const exam = examOf(input.exams);
  const offTarget = [...nutritionOff(context), ...routineOff(context)];
  if (exam && exam !== 'missing' && exam.outOfRange.length > 0) {
    offTarget.push(
      `${exam.outOfRange.length} ${exam.outOfRange.length === 1 ? 'marcador' : 'marcadores'} fora da faixa de referência no exame de ${exam.collectedOn}.`,
    );
  }
  return {
    version: COACH_REPORT_VERSION,
    profileName: input.profileName,
    generatedOn: date(input.today),
    objective: context.objective ? OBJECTIVES[context.objective] : 'Sem projeto ativo',
    period: `Últimos ${context.days} dias: ${range(context.ranges.current)}`,
    previousPeriod: `Período anterior: ${range(context.ranges.previous)}`,
    changes: [...bodyChanges(context), ...routineChanges(context)],
    offTarget,
    questions: [...input.questions],
    sections: sections(context),
    exam,
    notice:
      'Números calculados pelo Evully a partir do que a pessoa registrou. Não é diagnóstico nem orientação médica.',
  };
}

/** File name of the report, such as "evully-relatorio-2026-12-03.pdf". */
export function coachReportFileName(today: string): string {
  return `evully-relatorio-${today}.pdf`;
}
