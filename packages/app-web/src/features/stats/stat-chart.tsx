import {
  addDays,
  formatLocalDate,
  niceAxis,
  parseLocalDate,
  targetStatus,
  type periodStart,
  type TargetStatus,
} from '@evully/app-core';
import { Badge, Card, EmptyState, Table, TableCell, TableHeader, TableRow } from '@evully/ui';
import type { ReactNode } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { statsMessages as m } from './messages.pt-BR';

export type From = ReturnType<typeof periodStart>;

/** A row of a chart; `partial` marks today or the current week, which are not over. */
export type StatRow = { date: string; partial?: boolean } & Record<
  string,
  number | string | boolean | null | undefined
>;

export interface StatSeries {
  key: string;
  name: string;
  /**
   * `dots`: one point per record; `line`: the highlighted line; `connected`:
   * a line with a mark on each record; `target`: dashed step line.
   */
  kind: 'bar' | 'line' | 'connected' | 'dots' | 'target';
}

/** Bars colored by where each value stands against its target (README §20.3). */
export interface TargetColoring {
  /** Key of the target series in the rows. */
  key: string;
  /** Going over is fine (sleep, steps, cardio). */
  overIsFine?: boolean;
}

const COLORS = {
  brand: 'var(--color-brand)',
  dots: 'var(--color-neutral)',
  target: 'var(--color-text-muted)',
  within: 'var(--color-positive)',
  outside: 'var(--color-caution)',
};

const shortDate = (date: string) => formatLocalDate(date).slice(0, 5);
const numberOf = (value: StatRow[string]) => (typeof value === 'number' ? value : null);

/** First and last value of each plotted series, for the text alternative (DESIGN.md §7). */
function seriesSummary(
  data: StatRow[],
  series: StatSeries[],
  format: (value: number) => string,
): string[] {
  return series.flatMap((s) => {
    const values = data.filter((row) => typeof row[s.key] === 'number');
    const first = values[0];
    const last = values.at(-1);
    if (!first || !last) return [];
    const point = (row: StatRow) => `${format(Number(row[s.key]))} (${shortDate(row.date)})`;
    return [m.chartSeries(s.name, point(first), point(last))];
  });
}

/** The series the header speaks about: the highlighted line, else the first one. */
const mainSeries = (series: StatSeries[]) =>
  series.find((s) => s.kind === 'line') ?? series.find((s) => s.kind !== 'target');

function statusOf(row: StatRow, key: string, coloring: TargetColoring | undefined) {
  if (!coloring) return null;
  return targetStatus(numberOf(row[key]), numberOf(row[coloring.key]), {
    overIsFine: coloring.overIsFine ?? false,
  });
}

const fillOf = (status: TargetStatus | null) =>
  status === null ? COLORS.brand : status === 'within' ? COLORS.within : COLORS.outside;

function renderSeries(s: StatSeries, data: StatRow[], coloring: TargetColoring | undefined) {
  const common = { dataKey: s.key, name: s.name, isAnimationActive: false };
  if (s.kind === 'bar') {
    return (
      <Bar key={s.key} {...common} fill={COLORS.brand} radius={[4, 4, 0, 0]}>
        {data.map((row) => (
          <Cell
            key={row.date}
            fill={fillOf(statusOf(row, s.key, coloring))}
            fillOpacity={row.partial ? 0.4 : 1}
          />
        ))}
      </Bar>
    );
  }
  if (s.kind === 'dots') {
    return (
      <Line
        key={s.key}
        {...common}
        stroke="transparent"
        dot={{ r: 3, fill: COLORS.dots, stroke: 'none' }}
      />
    );
  }
  if (s.kind === 'target') {
    return (
      <Line
        key={s.key}
        {...common}
        type="stepAfter"
        stroke={COLORS.target}
        strokeWidth={2}
        strokeDasharray="6 4"
        dot={false}
        connectNulls
      />
    );
  }
  const dot = s.kind === 'connected' ? { r: 4, fill: COLORS.brand, stroke: 'none' } : false;
  return (
    <Line key={s.key} {...common} stroke={COLORS.brand} strokeWidth={2} dot={dot} connectNulls />
  );
}

/**
 * The latest value, its target and where it stands (README §20.3), so the
 * chart reads without hovering. A partial row (today, this week) is only
 * used when nothing else has a value.
 */
function ChartHeadline({
  data,
  series,
  format,
  weekly,
  coloring,
}: {
  data: StatRow[];
  series: StatSeries[];
  format: (value: number) => string;
  weekly: boolean;
  coloring: TargetColoring | undefined;
}) {
  const main = mainSeries(series);
  if (!main) return null;
  const filled = data.filter((row) => numberOf(row[main.key]) !== null);
  const row = filled.filter((r) => !r.partial).at(-1) ?? filled.at(-1);
  if (!row) return null;
  const value = numberOf(row[main.key]) as number;
  const target = coloring ? numberOf(row[coloring.key]) : null;
  const status = statusOf(row, main.key, coloring);
  const day = formatLocalDate(row.date);
  const label = row.partial ? m.latestPartial(day) : weekly ? m.latestWeek(day) : m.latestDay(day);
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="text-title font-semibold tabular-nums">{format(value)}</span>
      {target !== null && (
        <span className="text-body text-text-muted">{m.targetOf(format(target))}</span>
      )}
      {status && (
        <Badge size="sm" tone={status === 'within' ? 'positive' : 'caution'}>
          {m.status[status]}
        </Badge>
      )}
      <span className="basis-full text-caption text-text-muted">{label}</span>
    </div>
  );
}

function Legend({
  series,
  coloring,
  hasPartial,
}: {
  series: StatSeries[];
  coloring: TargetColoring | undefined;
  hasPartial: boolean;
}) {
  const colored = coloring !== undefined && series.some((s) => s.kind === 'bar');
  return (
    <figcaption className="flex flex-wrap gap-4 pt-3 text-caption text-text-muted">
      {series
        .filter((s) => !(colored && s.kind === 'bar'))
        .map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={
                s.kind === 'dots'
                  ? 'size-2 rounded-full bg-neutral'
                  : s.kind === 'target'
                    ? 'h-0.5 w-4.5 border-t-2 border-dashed border-text-muted'
                    : s.kind === 'bar'
                      ? 'size-3 rounded-[3px] bg-brand'
                      : 'h-0.75 w-4.5 rounded-full bg-brand'
              }
            />
            {s.name}
          </span>
        ))}
      {colored && (
        <>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3 rounded-[3px] bg-positive" />
            {m.legendWithin}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3 rounded-[3px] bg-caution" />
            {m.legendOutside}
          </span>
        </>
      )}
      {hasPartial && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-neutral opacity-40" />
          {m.legendPartial}
        </span>
      )}
    </figcaption>
  );
}

/** "01/12/2026" or, for a week, "Semana de 24/11 a 30/11". */
const periodLabel = (date: string, weekly: boolean) =>
  weekly
    ? m.weekRange(shortDate(date), shortDate(addDays(parseLocalDate(date), 6)))
    : formatLocalDate(date);

/** The plotted numbers as a table (README §20.3): newest first, with the status. */
function StatTable({
  data,
  series,
  format,
  weekly,
  coloring,
}: {
  data: StatRow[];
  series: StatSeries[];
  format: (value: number) => string;
  weekly: boolean;
  coloring: TargetColoring | undefined;
}) {
  const main = mainSeries(series);
  const rows = [...data].reverse();
  return (
    <details>
      <summary className="cursor-pointer text-caption">{m.showTable}</summary>
      <div className="mt-2 max-h-72 overflow-auto">
        <Table>
          <thead>
            <tr>
              <TableHeader>{weekly ? m.tableWeek : m.tableDate}</TableHeader>
              {series.map((s) => (
                <TableHeader key={s.key}>{s.name}</TableHeader>
              ))}
              {coloring && <TableHeader>{m.tableStatus}</TableHeader>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const status = main ? statusOf(row, main.key, coloring) : null;
              return (
                <TableRow key={row.date}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {periodLabel(row.date, weekly)}
                    {row.partial ? ` (${m.partial})` : ''}
                  </th>
                  {series.map((s) => {
                    const value = numberOf(row[s.key]);
                    return (
                      <TableCell key={s.key}>{value === null ? '—' : format(value)}</TableCell>
                    );
                  })}
                  {coloring && <TableCell>{status ? m.status[status] : '—'}</TableCell>}
                </TableRow>
              );
            })}
          </tbody>
        </Table>
      </div>
    </details>
  );
}

const tickFormat = (decimals: number) => (value: number) =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

interface ChartOptions {
  axisFormat?: (value: number) => string;
  weekly: boolean;
  zeroLine: boolean;
  fromZero: boolean;
  integer: boolean;
  axisScale: number;
  coloring?: TargetColoring | undefined;
}

/** The plot itself: round axis, target coloring, partial rows and the tooltip. */
function ChartPlot({
  title,
  data,
  series,
  format,
  options,
}: {
  title: string;
  data: StatRow[];
  series: StatSeries[];
  format: (value: number) => string;
  options: ChartOptions;
}) {
  const { fromZero, integer, axisScale, zeroLine, weekly, coloring } = options;
  const axis = niceAxis(
    data.flatMap((row) => series.map((s) => numberOf(row[s.key]))),
    { fromZero, integer, scale: axisScale },
  );
  return (
    <div
      role="img"
      aria-label={m.chartAlt(title, data.length, seriesSummary(data, series, format))}
      className="h-56"
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--color-border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            stroke="var(--color-text-muted)"
            fontSize={12}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            domain={axis.domain}
            ticks={axis.ticks}
            interval={0}
            allowDataOverflow
            tickFormatter={options.axisFormat ?? tickFormat(axis.decimals)}
            stroke="var(--color-text-muted)"
            fontSize={12}
            tickLine={false}
            width={52}
          />
          {(zeroLine || axis.domain[0] < 0) && (
            <ReferenceLine y={0} stroke="var(--color-text-muted)" />
          )}
          <Tooltip
            formatter={(value, name, item) => {
              const row = item.payload as StatRow;
              const key = String(item.dataKey);
              const status = key === coloring?.key ? null : statusOf(row, key, coloring);
              const notes = [
                ...(status ? [m.status[status].toLowerCase()] : []),
                ...(row.partial ? [m.partial] : []),
              ];
              const suffix = notes.length ? ` (${notes.join(', ')})` : '';
              return [`${format(Number(value))}${suffix}`, String(name)];
            }}
            labelFormatter={(date) => periodLabel(String(date), weekly)}
            contentStyle={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 8,
              color: 'var(--color-text)',
            }}
          />
          {series.map((s) => renderSeries(s, data, coloring))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One statistic over time (README §13.2, §20.3), with a header, a legend and a text alternative. */
export function StatChart({
  id,
  title,
  hint,
  action,
  data,
  series,
  format,
  axisFormat,
  unit,
  weekly = false,
  zeroLine = false,
  fromZero = false,
  integer = false,
  axisScale = 1,
  coloring,
  headline = true,
}: {
  id: string;
  title: string;
  hint?: string;
  action?: ReactNode;
  data: StatRow[];
  series: StatSeries[];
  format: (value: number) => string;
  /** Labels of the y axis; by default the numbers with the decimals the steps need. */
  axisFormat?: (value: number) => string;
  /** Unit of the y axis, shown above it. */
  unit?: string;
  /** Rows are weeks: the tooltip says "Semana de …". */
  weekly?: boolean;
  zeroLine?: boolean;
  fromZero?: boolean;
  /** Counts: the axis has no fractions. */
  integer?: boolean;
  /** Steps computed in another unit (60: minutes on an axis in hours). */
  axisScale?: number;
  coloring?: TargetColoring;
  headline?: boolean;
}) {
  const hasPartial = data.some((row) => row.partial);
  return (
    <Card aria-labelledby={id} className="min-w-0 gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col">
          <h2 id={id} className="text-heading font-semibold">
            {title}
          </h2>
          {hint && <p className="text-caption text-text-muted">{hint}</p>}
        </div>
        {action}
      </div>
      {data.length === 0 ? (
        <EmptyState className="py-12">{m.emptyPeriod}</EmptyState>
      ) : (
        <figure className="m-0 flex flex-col gap-2">
          {headline && (
            <ChartHeadline
              data={data}
              series={series}
              format={format}
              weekly={weekly}
              coloring={coloring}
            />
          )}
          {unit && <span className="text-caption text-text-muted">{m.axisUnit(unit)}</span>}
          <ChartPlot
            title={title}
            data={data}
            series={series}
            format={format}
            options={{
              ...(axisFormat ? { axisFormat } : {}),
              weekly,
              zeroLine,
              fromZero,
              integer,
              axisScale,
              coloring,
            }}
          />
          <Legend series={series} coloring={coloring} hasPartial={hasPartial} />
          <StatTable
            data={data}
            series={series}
            format={format}
            weekly={weekly}
            coloring={coloring}
          />
        </figure>
      )}
    </Card>
  );
}
