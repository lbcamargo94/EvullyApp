import { foldParts, inPeriod, localDateOf, macroShares, partsOf } from '@evully/app-core';
import type { CardioSessionDto, NutritionHistory, WorkoutStats } from '@evully/contracts';
import { Card } from '@evully/ui';
import type { ReactNode } from 'react';
import { activityLabels } from '../cardio/messages.pt-BR';
import { colorParts, DonutChart } from '../shared/charts/donut-chart';
import { chartPartsMessages } from '../shared/charts/messages.pt-BR';
import { RankedBars } from '../shared/charts/ranked-bars';
import { muscleGroupLabels } from '../workouts/messages.pt-BR';
import { formatWhole, partsMessages as m } from './messages.pt-BR';
import type { From } from './stat-chart';

function PartsCard({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <Card aria-labelledby={id} className="min-w-0 gap-3">
      <div className="flex flex-col">
        <h2 id={id} className="text-heading font-semibold">
          {title}
        </h2>
        <p className="text-caption text-text-muted">{hint}</p>
      </div>
      {children}
    </Card>
  );
}

/** Mean per day of the days with food eaten, as shares of the energy (README §20.3). */
export function MacrosChart({ history, from }: { history: NutritionHistory; from: From }) {
  const days = inPeriod(history, from).filter((d) => d.caloriesKcal > 0);
  if (days.length === 0) return null;
  const mean = (pick: (d: NutritionHistory[number]) => number) =>
    days.reduce((s, d) => s + pick(d), 0) / days.length;
  const macros = macroShares({
    proteinG: mean((d) => d.proteinG),
    carbohydrateG: mean((d) => d.carbohydrateG),
    fatG: mean((d) => d.fatG),
  });
  if (!macros) return null;
  const kcal = macros.reduce((s, p) => s + p.kcal, 0);
  return (
    <PartsCard id="stats-macros" title={m.macrosTitle} hint={m.macrosHint(days.length)}>
      <DonutChart
        title={m.macrosTitle}
        parts={colorParts(
          macros.map((p) => ({
            key: p.key,
            label: m.macroLabels[p.key],
            value: p.grams,
            percent: p.percent,
          })),
        )}
        center={{ value: `${formatWhole(kcal)} kcal`, caption: m.perDay }}
        format={(grams) => `${formatWhole(grams)} g/dia`}
      />
    </PartsCard>
  );
}

/** Minutes of the period per activity: the three largest and "Outros". */
export function CardioActivitiesChart({
  sessions,
  from,
}: {
  sessions: CardioSessionDto[];
  from: From;
}) {
  const inRange = inPeriod(
    sessions.map((s) => ({ ...s, date: s.sessionDate })),
    from,
  );
  const totals = new Map<string, { label: string; value: number }>();
  for (const s of inRange) {
    const custom = s.activityType === 'custom' && s.activityName;
    const key = custom ? `custom:${s.activityName}` : s.activityType;
    const label = custom ? (s.activityName ?? '') : activityLabels[s.activityType];
    totals.set(key, { label, value: (totals.get(key)?.value ?? 0) + s.durationMinutes });
  }
  const parts = foldParts(
    [...totals.entries()].map(([key, v]) => ({ key, ...v })),
    chartPartsMessages.other,
  );
  if (parts.length < 2) return null;
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <PartsCard id="stats-cardio-activities" title={m.cardioTitle} hint={m.cardioHint}>
      <DonutChart
        title={m.cardioTitle}
        parts={colorParts(parts)}
        center={{ value: `${formatWhole(total)} min`, caption: m.inPeriod }}
        format={(minutes) => `${formatWhole(minutes)} min`}
      />
    </PartsCard>
  );
}

/** Completed sets of the period per primary muscle group, largest first. */
export function MuscleGroupsChart({ stats, from }: { stats: WorkoutStats; from: From }) {
  const sessions = inPeriod(
    stats.map((s) => ({ date: localDateOf(s.startedAt), exercises: s.exercises })),
    from,
  );
  const sets = new Map<string, number>();
  for (const e of sessions.flatMap((s) => s.exercises)) {
    sets.set(e.muscleGroup, (sets.get(e.muscleGroup) ?? 0) + e.completedSets);
  }
  const parts = partsOf(
    [...sets.entries()].map(([key, value]) => ({
      key,
      label: muscleGroupLabels[key as keyof typeof muscleGroupLabels],
      value,
    })),
  );
  if (parts.length === 0) return null;
  return (
    <PartsCard id="stats-muscle-groups" title={m.groupsTitle} hint={m.groupsHint}>
      <RankedBars title={m.groupsTitle} parts={parts} format={m.sets} />
    </PartsCard>
  );
}
