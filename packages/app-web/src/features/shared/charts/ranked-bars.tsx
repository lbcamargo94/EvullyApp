import type { Part } from '@evully/app-core';
import { PartsTable } from './donut-chart';
import { chartPartsMessages as m } from './messages.pt-BR';

/**
 * Horizontal bars, largest first, with the value and share beside each one
 * (README §20.3): for many parts (meals, muscle groups), where a donut would
 * need more colors than the palette has. One hue; the order carries the rank.
 */
export function RankedBars({
  title,
  parts,
  format,
}: {
  title: string;
  parts: Part[];
  format: (value: number) => string;
}) {
  const max = Math.max(...parts.map((p) => p.value), 0);
  const alt = m.barsAlt(
    title,
    parts.map((p) => m.partText(p.label, format(p.value), m.percent(p.percent))),
  );
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={alt} className="flex flex-col gap-2">
        {parts.map((p) => (
          <li key={p.key} className="grid grid-cols-[8rem_1fr_9rem] items-center gap-3 text-body">
            <span className="truncate">{p.label}</span>
            <span aria-hidden="true" className="h-3 rounded-full bg-surface-muted">
              <span
                className="block h-full rounded-full bg-chart-1"
                style={{ width: `${max > 0 ? (p.value / max) * 100 : 0}%` }}
              />
            </span>
            <span className="text-right tabular-nums">
              {format(p.value)}{' '}
              <span className="text-caption text-text-muted">{m.percent(p.percent)}</span>
            </span>
          </li>
        ))}
      </ul>
      <PartsTable parts={parts} format={format} />
    </div>
  );
}
