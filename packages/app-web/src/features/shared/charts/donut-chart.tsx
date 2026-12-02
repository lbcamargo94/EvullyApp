import type { Part } from '@evully/app-core';
import { Table, TableCell, TableHeader, TableRow } from '@evully/ui';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { chartPartsMessages as m } from './messages.pt-BR';

/**
 * Slot colors in a fixed order (README §20.3, DESIGN.md §7); the color
 * follows the part, never its rank. "Outros" is gray on purpose.
 */
const SLOT_COLORS = ['var(--color-chart-1)', 'var(--color-chart-2)', 'var(--color-chart-3)'];
const OTHER_COLOR = 'var(--color-chart-other)';

export const slotColor = (index: number, key: string) =>
  key === 'other' ? OTHER_COLOR : (SLOT_COLORS[index] ?? OTHER_COLOR);

const SWATCH: Record<string, string> = {
  'var(--color-chart-1)': 'bg-chart-1',
  'var(--color-chart-2)': 'bg-chart-2',
  'var(--color-chart-3)': 'bg-chart-3',
  [OTHER_COLOR]: 'bg-chart-other',
};

export interface ColoredPart extends Part {
  color: string;
}

/** Parts in the order given, each with its slot color. */
export const colorParts = (parts: readonly Part[]): ColoredPart[] =>
  parts.map((p, i) => ({ ...p, color: slotColor(i, p.key) }));

/**
 * A donut for up to three parts and "Outros" (README §20.3): the total in
 * the middle, and a legend with the name, value and share of each part, so
 * the color is never the only information. A table view is one click away.
 */
export function DonutChart({
  title,
  parts,
  center,
  format,
}: {
  title: string;
  parts: ColoredPart[];
  /** Total in the middle, such as "1.940 kcal" with "das macros" below. */
  center: { value: string; caption: string };
  format: (value: number) => string;
}) {
  const alt = m.donutAlt(
    title,
    parts.map((p) => m.partText(p.label, format(p.value), m.percent(p.percent))),
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-5">
        <div role="img" aria-label={alt} className="relative size-40 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={parts}
                dataKey="value"
                nameKey="label"
                innerRadius="62%"
                outerRadius="100%"
                startAngle={90}
                endAngle={-270}
                stroke="var(--color-surface)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {parts.map((p) => (
                  <Cell key={p.key} fill={p.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div
            aria-hidden="true"
            className="absolute inset-0 flex flex-col items-center justify-center text-center"
          >
            <span className="text-body font-semibold tabular-nums">{center.value}</span>
            <span className="text-caption text-text-muted">{center.caption}</span>
          </div>
        </div>
        <ul className="flex min-w-40 flex-1 flex-col gap-2">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2 text-body">
              <span
                aria-hidden="true"
                className={`size-3 shrink-0 rounded-[3px] ${SWATCH[p.color] ?? 'bg-chart-other'}`}
              />
              <span className="flex-1">{p.label}</span>
              <span className="tabular-nums text-text-muted">{format(p.value)}</span>
              <span className="w-11 text-right font-semibold tabular-nums">
                {m.percent(p.percent)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <PartsTable parts={parts} format={format} />
    </div>
  );
}

/** The same numbers as a table, for print, screen readers and color-blind reading. */
export function PartsTable({ parts, format }: { parts: Part[]; format: (v: number) => string }) {
  return (
    <details>
      <summary className="cursor-pointer text-caption">{m.showTable}</summary>
      <Table className="mt-2">
        <thead>
          <tr>
            <TableHeader>{m.part}</TableHeader>
            <TableHeader>{m.value}</TableHeader>
            <TableHeader>{m.share}</TableHeader>
          </tr>
        </thead>
        <tbody>
          {parts.map((p) => (
            <TableRow key={p.key}>
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {p.label}
              </th>
              <TableCell>{format(p.value)}</TableCell>
              <TableCell>{m.percent(p.percent)}</TableCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </details>
  );
}
