import {
  formatCm,
  formatKg,
  inPeriod,
  localToday,
  parseLocalDate,
  periodStart,
  useActiveProject,
  useCurrentProfile,
  useSleepTarget,
  weeklyAverages,
  weeklyRates,
  STATS_PERIODS,
  type LocalDate,
  type StatsPeriod,
} from '@evully/app-core';
import type {
  MeasurementSummary,
  NutritionHistory,
  SleepLogDto,
  WeightSummary,
} from '@evully/contracts';
import { NativeSelect, ScreenHeader, SegmentedControl } from '@evully/ui';
import { useState } from 'react';
import { formatDuration } from '../sleep/messages.pt-BR';
import { CardioChart, StepsChart, WorkoutCharts } from './activity-charts';
import { formatRate, formatWhole, statsMessages as m } from './messages.pt-BR';
import { CardioActivitiesChart, MacrosChart, MuscleGroupsChart } from './parts-charts';
import { PeriodComparison } from './period-comparison';
import { useRoutineData, useStatsData } from './use-stats-data';
import { DailyStatChart } from './daily-chart';
import { StatChart, type From } from './stat-chart';

const kg = formatKg;
const hours = (minutes: number) => `${formatWhole(minutes / 60)}h`;

/** Statistics (README §13.2): one chart per indicator, all in the same period. */
export function StatsScreen() {
  const { profileId } = useCurrentProfile();
  const { data: project } = useActiveProject(profileId);
  const projectStart = project?.startDate ?? null;
  const [chosen, setChosen] = useState<StatsPeriod | null>(null);
  const period = chosen ?? (projectStart ? 'project' : 'days90');
  if (!profileId) return null;
  const today = localToday();
  const from = periodStart(period, today, projectStart ? parseLocalDate(projectStart) : null);

  return (
    <>
      <ScreenHeader
        title={m.title}
        actions={
          <SegmentedControl
            label={m.periodLabel}
            options={STATS_PERIODS.filter((p) => p !== 'project' || projectStart).map((p) => ({
              value: p,
              label: m.periods[p],
            }))}
            value={period}
            onChange={setChosen}
          />
        }
      />
      <StatsCharts profileId={profileId} from={from} today={today} />
    </>
  );
}

/** A chart only for the modules with records; a hint when there is nothing at all. */
function StatsCharts({
  profileId,
  from,
  today,
}: {
  profileId: string;
  from: From;
  today: LocalDate;
}) {
  const data = useStatsData(profileId);
  const routine = useRoutineData(profileId, data);
  const any = [
    data.measured,
    data.nutrition,
    data.nights,
    data.workouts,
    data.cardioSessions,
    data.steps,
  ].some((records) => records.length > 0);
  if (!any && !data.weighed) return <p className="text-text-muted">{m.emptyAll}</p>;

  return (
    <div className="flex flex-col gap-5">
      <PeriodComparison
        weight={data.weighed}
        measurements={data.measured}
        training={data.training}
        routine={routine}
        objective={data.objective}
        today={today}
      />
      <div className="grid gap-5 sm:grid-cols-[repeat(auto-fit,minmax(420px,1fr))]">
        {data.weighed && <WeightCharts summary={data.weighed} from={from} />}
        <MeasurementChart items={data.measured} from={from} />
        <NutritionCharts history={data.nutrition} from={from} today={today} />
        <MacrosChart history={data.nutrition} from={from} />
        <SleepChart profileId={profileId} nights={data.nights} from={from} today={today} />
        <WorkoutCharts stats={data.workouts} from={from} today={today} />
        <MuscleGroupsChart stats={data.workouts} from={from} />
        <CardioChart
          sessions={data.cardioSessions}
          target={data.cardioTarget}
          from={from}
          today={today}
        />
        <CardioActivitiesChart sessions={data.cardioSessions} from={from} />
        <StepsChart habit={data.stepsHabit} history={data.steps} from={from} today={today} />
      </div>
    </div>
  );
}

/** Daily weight and moving average, weekly averages and the speed of change. */
function WeightCharts({ summary, from }: { summary: WeightSummary; from: From }) {
  const series = inPeriod(summary.series, from);
  const weeks = weeklyAverages(series.map((p) => ({ date: p.date, value: p.weightKg })));
  const rates = weeklyRates(weeks);
  return (
    <>
      <StatChart
        id="stats-weight"
        title={m.weightTitle}
        data={series.map((p) => ({ date: p.date, weightKg: p.weightKg, trend: p.trend }))}
        series={[
          { key: 'weightKg', name: m.weightDaily, kind: 'dots' },
          { key: 'trend', name: m.weightTrend, kind: 'line' },
        ]}
        format={kg}
        unit="kg"
      />
      <StatChart
        id="stats-weekly"
        title={m.weeklyTitle}
        data={weeks.map((w) => ({ date: w.weekStart, average: w.average }))}
        series={[{ key: 'average', name: m.weeklyAverage, kind: 'connected' }]}
        format={kg}
        unit="kg"
        weekly
      />
      <StatChart
        id="stats-rate"
        title={m.rateTitle}
        hint={m.rateHint}
        data={rates.map((r) => ({ date: r.weekStart, rate: r.ratePerWeek }))}
        series={[{ key: 'rate', name: m.rate, kind: 'bar' }]}
        format={formatRate}
        unit="kg por semana"
        weekly
        zeroLine
        fromZero
      />
    </>
  );
}

function MeasurementChart({ items, from }: { items: MeasurementSummary['items']; from: From }) {
  const [selected, setSelected] = useState<string | null>(null);
  const item =
    items.find((i) => i.id === selected) ?? items.find((i) => i.bodyRegion === 'waist') ?? items[0];
  if (!item) return null;
  return (
    <StatChart
      id="stats-measurements"
      title={m.measurementsTitle}
      action={
        <label className="flex items-center gap-2 text-body">
          <span className="text-text-muted">{m.measurementLabel}</span>
          <NativeSelect
            value={item.id}
            onChange={(e) => setSelected(e.target.value)}
            className="min-h-9 w-auto px-2"
          >
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      }
      data={inPeriod(item.series, from).map((p) => ({ date: p.date, value: p.valueCm }))}
      series={[{ key: 'value', name: item.name, kind: 'connected' }]}
      format={formatCm}
      unit="cm"
    />
  );
}

function NutritionCharts({
  history,
  from,
  today,
}: {
  history: NutritionHistory;
  from: From;
  today: LocalDate;
}) {
  if (history.length === 0) return null;
  const days = inPeriod(history, from);
  return (
    <>
      <DailyStatChart
        id="stats-calories"
        title={m.caloriesTitle}
        hint={m.nutritionHint}
        name={m.calories}
        rows={days.map((d) => ({
          date: d.date,
          value: d.caloriesKcal,
          target: d.targetCaloriesKcal,
        }))}
        today={today}
        format={(v) => `${formatWhole(v)} kcal`}
        unit="kcal"
      />
      <DailyStatChart
        id="stats-protein"
        title={m.proteinTitle}
        hint={m.nutritionHint}
        name={m.protein}
        rows={days.map((d) => ({ date: d.date, value: d.proteinG, target: d.targetProteinG }))}
        today={today}
        format={(v) => `${formatWhole(v)} g`}
        unit="g"
      />
    </>
  );
}

/** Nights of the period, oldest first, against today's target. */
function SleepChart({
  profileId,
  nights,
  from,
  today,
}: {
  profileId: string;
  nights: SleepLogDto[];
  from: From;
  today: LocalDate;
}) {
  const { data: target = null } = useSleepTarget(profileId);
  if (nights.length === 0) return null;
  const all = nights.map((n) => ({
    date: n.sleepDate,
    value: n.durationMinutes,
    target: target?.minutesPerNight ?? null,
  }));
  return (
    <DailyStatChart
      id="stats-sleep"
      title={m.sleepTitle}
      name={m.sleep}
      rows={inPeriod(all, from).reverse()}
      today={today}
      format={(v) => formatDuration(Math.round(v))}
      unit="horas"
      axisFormat={hours}
      axisScale={60}
      integer
      overIsFine
    />
  );
}
