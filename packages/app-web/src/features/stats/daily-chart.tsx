import { isPartialDay, weeklyRows, type DayRow, type LocalDate } from '@evully/app-core';
import { SegmentedControl } from '@evully/ui';
import { useState } from 'react';
import { statsMessages as m } from './messages.pt-BR';
import { StatChart, type StatRow } from './stat-chart';

type Granularity = 'week' | 'day';
const GRANULARITIES: readonly Granularity[] = ['week', 'day'];

/**
 * A daily series against its target (calories, protein, sleep, steps):
 * weekly means by default, so ninety thin bars do not hide the trend, or
 * one bar per day. Today, or this week, is marked as partial (README §20.3).
 */
export function DailyStatChart({
  id,
  title,
  hint,
  name,
  rows,
  today,
  format,
  unit,
  overIsFine = false,
  axisFormat,
  axisScale,
  integer,
}: {
  id: string;
  title: string;
  hint?: string;
  /** Name of the bars in the legend ("Consumido", "Duração da noite"). */
  name: string;
  rows: DayRow[];
  today: LocalDate;
  format: (value: number) => string;
  unit?: string;
  overIsFine?: boolean;
  axisFormat?: (value: number) => string;
  axisScale?: number;
  integer?: boolean;
}) {
  const [granularity, setGranularity] = useState<Granularity>('week');
  const weekly = granularity === 'week';
  const data: StatRow[] = weekly
    ? weeklyRows(rows, today).map((w) => ({
        date: w.date,
        value: w.value,
        target: w.target,
        partial: w.partial,
      }))
    : rows.map((r) => ({ ...r, partial: isPartialDay(r.date, today) }));
  const hasTarget = rows.some((r) => r.target !== null);
  return (
    <StatChart
      id={id}
      title={title}
      {...(hint ? { hint } : {})}
      action={
        <SegmentedControl
          label={m.granularityLabel}
          options={GRANULARITIES.map((g) => ({ value: g, label: m.granularity[g] }))}
          value={granularity}
          onChange={setGranularity}
        />
      }
      data={data}
      series={[
        { key: 'value', name: weekly ? m.weeklyMean(name) : name, kind: 'bar' },
        ...(hasTarget ? [{ key: 'target', name: m.target, kind: 'target' as const }] : []),
      ]}
      format={format}
      {...(unit ? { unit } : {})}
      {...(axisFormat ? { axisFormat } : {})}
      {...(axisScale ? { axisScale } : {})}
      {...(integer ? { integer } : {})}
      {...(hasTarget ? { coloring: { key: 'target', overIsFine } } : {})}
      weekly={weekly}
      fromZero
    />
  );
}
