import type { NutritionDay } from '@evully/contracts';
import { REFERENCE_NUTRIENTS, type ReferenceNutrientKey } from '@evully/domain';
import { Card, Table, TableCell, TableHeader, TableRow } from '@evully/ui';
import {
  formatReferenceValue,
  nutrientLabels,
  referenceMessages as m,
} from './reference-messages.pt-BR';

const unitOf = (key: ReferenceNutrientKey) =>
  REFERENCE_NUTRIENTS.find((n) => n.key === key)?.unit ?? 'mg';

/**
 * Micronutrients of what was eaten (README §9.10). A total with items
 * without data says so; there is no daily reference: the app does not judge
 * the amounts.
 */
export function DayMicronutrients({ day }: { day: NutritionDay }) {
  const eaten = day.logs.filter((l) => l.consumedAt).length;
  if (eaten === 0) return null;
  return (
    <Card aria-labelledby="day-micronutrients-title" className="gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="day-micronutrients-title" className="text-heading font-semibold">
          {m.dayTitle}
        </h3>
        <p className="text-caption text-text-muted">{m.dayIntro}</p>
      </div>
      <Table aria-label={m.dayTitle}>
        <thead>
          <tr>
            <TableHeader>{m.nutrient}</TableHeader>
            <TableHeader className="text-right">{m.dayTotal}</TableHeader>
            <TableHeader>{m.dayData}</TableHeader>
          </tr>
        </thead>
        <tbody>
          {day.micronutrients.map((t) => (
            <TableRow key={t.key}>
              <TableCell>{nutrientLabels[t.key]}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatReferenceValue(t.total, unitOf(t.key))}
              </TableCell>
              <TableCell className="text-caption text-text-muted">
                {t.missing === 0 ? m.complete : m.incomplete(eaten - t.missing, eaten)}
              </TableCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
