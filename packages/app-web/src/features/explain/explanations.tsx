import {
  formatKg,
  formatLocalDate,
  localToday,
  nutrientInputs,
  trendInputs,
  type DayNutrient,
} from '@evully/app-core';
import type { NutritionDay, WeightDisplay, WeightSummary } from '@evully/contracts';
import { formatNumber } from '../nutrition/messages.pt-BR';
import { explainMessages as m } from './messages.pt-BR';
import { WhyThisNumber, type Figure } from './why-this-number';

const shortDate = (date: string) => formatLocalDate(date).slice(0, 5);

/** The weight card: the 7-day moving average, or the latest weighing (README §7.2). */
export function WeightWhy({
  summary,
  display,
}: {
  summary: WeightSummary;
  display: WeightDisplay;
}) {
  if (display !== 'trend') {
    return (
      <WhyThisNumber
        title={m.weightCurrentTitle}
        how={`${m.weightCurrent} ${m.sinceStart}`}
        figures={
          summary.current
            ? [
                {
                  label: formatLocalDate(summary.current.date),
                  value: formatKg(summary.current.weightKg),
                },
              ]
            : []
        }
      />
    );
  }
  const inputs = trendInputs(summary, localToday());
  const figures: Figure[] = inputs.days.map((d) => ({
    label: shortDate(d.date),
    value: formatKg(d.weightKg),
  }));
  return (
    <WhyThisNumber
      title={m.weightTrendTitle}
      how={`${m.weightTrend(inputs.windowDays, inputs.minDays)} ${m.sinceStart}`}
      figures={figures}
    >
      <p className="text-caption text-text-muted">
        {m.windowLabel(shortDate(inputs.from), shortDate(inputs.to))}
        {inputs.days.length === 0 && ` · ${m.noDays}`}
      </p>
      {inputs.trend === null && inputs.days.length > 0 && (
        <p className="text-caption text-text-muted">{m.weightTrendMissing(inputs.minDays)}</p>
      )}
    </WhyThisNumber>
  );
}

/** Today's calories or protein: eaten foods against the target in force (README §9.6). */
export function NutrientWhy({ day, nutrient }: { day: NutritionDay; nutrient: DayNutrient }) {
  const inputs = nutrientInputs(day, nutrient);
  const unit = nutrient === 'calories' ? 'kcal' : 'g';
  const amount = (value: number) => `${formatNumber(value)} ${unit}`;
  const figures: Figure[] = [
    { label: m.consumedLogs, value: String(inputs.consumedLogs) },
    { label: m.plannedLogs, value: String(inputs.plannedLogs) },
    { label: m.nutrient[nutrient], value: amount(inputs.consumed) },
    { label: m.target, value: inputs.target === null ? m.noTarget : amount(inputs.target) },
  ];
  if (inputs.targetSince) {
    figures.push({ label: m.targetSince, value: formatLocalDate(inputs.targetSince) });
  }
  if (inputs.targetPercent !== null) {
    figures.push({ label: m.ofTarget, value: `${inputs.targetPercent}%` });
  }
  return <WhyThisNumber title={m.nutrient[nutrient]} how={m.nutrientHow} figures={figures} />;
}

/** Training volume in "Comparar períodos": Σ load × reps of the sets done (README §20.1). */
export function VolumeWhy({
  workouts,
  sets,
  volumeKg,
  days,
}: {
  workouts: number;
  sets: number;
  volumeKg: number;
  days: number;
}) {
  return (
    <WhyThisNumber
      title={m.volumeTitle}
      how={m.volumeHow}
      figures={[
        { label: m.workouts, value: formatNumber(workouts) },
        { label: m.sets, value: formatNumber(sets) },
        { label: m.volume, value: `${formatNumber(volumeKg)} kg` },
      ]}
    >
      <p className="text-caption text-text-muted">{m.periodDays(days)}</p>
    </WhyThisNumber>
  );
}
