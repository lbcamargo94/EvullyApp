import { macroShares, partsOf } from '@evully/app-core';
import type { NutritionDay } from '@evully/contracts';
import { Card } from '@evully/ui';
import { colorParts, DonutChart } from '../shared/charts/donut-chart';
import { RankedBars } from '../shared/charts/ranked-bars';
import { dietMessages as m, formatNumber, mealLabels } from './messages.pt-BR';

const MACRO_LABELS = { proteinG: 'Proteína', carbohydrateG: 'Carboidratos', fatG: 'Gorduras' };

/** Calories of what was eaten in each meal, largest first. */
function mealParts(day: NutritionDay) {
  const meals = new Map<string, { label: string; value: number }>();
  for (const log of day.logs) {
    if (!log.consumedAt) continue;
    const key = log.mealType === 'custom' ? `custom:${log.mealName ?? ''}` : log.mealType;
    const label = log.mealType === 'custom' ? (log.mealName ?? '') : mealLabels[log.mealType];
    const meal = meals.get(key) ?? { label, value: 0 };
    meals.set(key, { label, value: meal.value + log.nutrients.caloriesKcal });
  }
  return partsOf([...meals.entries()].map(([key, v]) => ({ key, ...v })));
}

/**
 * What the eaten calories are made of (README §20.3): the share of each
 * macronutrient (4, 4 and 9 kcal per gram) and the calories of each meal.
 * Only foods marked as eaten count, like the day's total.
 */
export function DayComposition({ day }: { day: NutritionDay }) {
  const macros = macroShares(day.totals.consumed);
  if (!macros) return null;
  const meals = mealParts(day);
  const macroKcal = macros.reduce((s, p) => s + p.kcal, 0);
  const parts = colorParts(
    macros.map((p) => ({
      key: p.key,
      label: MACRO_LABELS[p.key],
      value: p.grams,
      percent: p.percent,
    })),
  );
  return (
    <Card aria-labelledby="day-composition-title" className="gap-5">
      <div className="flex flex-col gap-1">
        <h3 id="day-composition-title" className="text-heading font-semibold">
          {m.compositionTitle}
        </h3>
        <p className="text-caption text-text-muted">{m.compositionHint}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="day-macros-title" className="flex flex-col gap-3">
          <h4 id="day-macros-title" className="text-body font-medium">
            {m.macrosTitle}
          </h4>
          <DonutChart
            title={m.macrosTitle}
            parts={parts}
            center={{ value: m.kcal(formatNumber(Math.round(macroKcal))), caption: m.macrosCenter }}
            format={(grams) => `${formatNumber(Math.round(grams))} g`}
          />
        </section>
        {meals.length > 1 && (
          <section aria-labelledby="day-meals-title" className="flex flex-col gap-3">
            <h4 id="day-meals-title" className="text-body font-medium">
              {m.mealsTitle}
            </h4>
            <RankedBars
              title={m.mealsTitle}
              parts={meals}
              format={(kcal) => m.kcal(formatNumber(Math.round(kcal)))}
            />
          </section>
        )}
      </div>
    </Card>
  );
}
