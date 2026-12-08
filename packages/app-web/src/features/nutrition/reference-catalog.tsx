import {
  errorCode,
  parseDecimal,
  useReferenceDataset,
  useReferenceFood,
  useReferenceSearch,
  useUseReferenceFood,
} from '@evully/app-core';
import {
  missingRequiredNutrients,
  REFERENCE_NUTRIENTS,
  REFERENCE_SCALE_MAX_G,
  REFERENCE_SEARCH_LIMIT,
  scaleReferenceValue,
  type ReferenceFood,
  type ReferenceNutrientKey,
} from '@evully/domain';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  NativeSelect,
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@evully/ui';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  formatReferenceNumber,
  formatReferenceValue,
  listNutrients,
  nutrientLabels,
  referenceMessages as m,
} from './reference-messages.pt-BR';

const MAIN: ReferenceNutrientKey[] = ['energyKcal', 'protein', 'carbohydrate', 'fat', 'fiber'];
const unitOf = (key: ReferenceNutrientKey) =>
  REFERENCE_NUTRIENTS.find((n) => n.key === key)?.unit ?? 'g';
const shown = (food: ReferenceFood, key: ReferenceNutrientKey, grams = 100) =>
  formatReferenceValue(scaleReferenceValue(food.values[key], grams), unitOf(key));

/** Grams typed in "Calcular para", or null when it cannot be used. */
function readGrams(text: string): number | null {
  const grams = parseDecimal(text);
  return grams !== null && grams >= 1 && grams <= REFERENCE_SCALE_MAX_G ? grams : null;
}

/** Nutrição › Composição (README §9.10): search the TACO and read a food's composition. */
export function ReferenceCatalog() {
  const dataset = useReferenceDataset();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const results = useReferenceSearch(query, group);
  const food = useReferenceFood(code);

  if (dataset.isError) return <Alert tone="danger" title={m.failed} />;
  if (!dataset.data) return <p className="text-text-muted">{m.loading}</p>;
  const searching = query.trim() !== '' || group !== null;

  return (
    <>
      <p className="max-w-3xl text-text-muted">{m.intro}</p>
      <div className="flex flex-wrap items-start gap-6">
        <Card aria-labelledby="reference-search-title" className="flex-[1_1_340px]">
          <h2 id="reference-search-title" className="text-heading font-semibold">
            {m.searchTitle}
          </h2>
          <Input
            type="search"
            aria-label={m.search}
            placeholder={m.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Field id="reference-group" label={m.group}>
            <NativeSelect
              id="reference-group"
              value={group ?? ''}
              onChange={(e) => setGroup(e.target.value || null)}
            >
              <option value="">{m.allGroups}</option>
              {dataset.data.groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {searching ? (
            <>
              <p className="text-caption text-text-muted" aria-live="polite">
                {m.results(results.length, REFERENCE_SEARCH_LIMIT)}
              </p>
              <ul className="flex flex-col gap-1" aria-label={m.searchTitle}>
                {results.map((f) => (
                  <li key={f.code}>
                    <button
                      type="button"
                      aria-current={f.code === code ? 'true' : undefined}
                      onClick={() => setCode(f.code)}
                      className="flex w-full flex-col items-start rounded-md px-3 py-2 text-left hover:bg-surface-muted aria-[current=true]:bg-brand-soft"
                    >
                      <span className="font-semibold">{f.name}</span>
                      <span className="text-caption text-text-muted">
                        {m.summary(shown(f, 'energyKcal'), shown(f, 'protein'))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-text-muted">{m.typeToSearch}</p>
          )}
        </Card>
        {food ? (
          <ReferenceDetail food={food} citation={dataset.data.citation} />
        ) : (
          <Card className="flex-[2_1_420px]">
            <p className="text-text-muted">{m.detailEmpty}</p>
          </Card>
        )}
      </div>
    </>
  );
}

function NutrientTable({
  food,
  keys,
  label,
  grams,
}: {
  food: ReferenceFood;
  keys: readonly ReferenceNutrientKey[];
  label: string;
  /** A second column for this amount, when it is not 100 g. */
  grams: number | null;
}) {
  const scaled = grams !== null && grams !== 100;
  return (
    <Table aria-label={label}>
      <thead>
        <tr>
          <TableHeader>{m.nutrient}</TableHeader>
          <TableHeader className="text-right">{m.amount}</TableHeader>
          {scaled && (
            <TableHeader className="text-right">
              {m.inQuantity(formatReferenceNumber(grams))}
            </TableHeader>
          )}
        </tr>
      </thead>
      <tbody>
        {keys.map((key) => (
          <TableRow key={key}>
            <TableCell>{nutrientLabels[key]}</TableCell>
            <TableCell className="text-right">{shown(food, key)}</TableCell>
            {scaled && <TableCell className="text-right">{shown(food, key, grams)}</TableCell>}
          </TableRow>
        ))}
      </tbody>
    </Table>
  );
}

/** "Usar este alimento": the catalog item, created once (README §9.10). */
function UseFood({ food }: { food: ReferenceFood }) {
  const use = useUseReferenceFood();
  const [, setParams] = useSearchParams();
  const [result, setResult] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const missing = missingRequiredNutrients(food);

  if (missing.length > 0) {
    return <p className="text-caption text-text-muted">{m.cannotUse(listNutrients(missing))}</p>;
  }
  const run = async () => {
    try {
      const { food: item, created } = await use.mutateAsync(food.code);
      setError(null);
      setResult({ id: item.id, text: created ? m.created(item.name) : m.existing(item.name) });
    } catch (e) {
      setResult(null);
      setError(errorCode(e) === 'food.duplicate' ? m.duplicate : m.useFailed);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption text-text-muted">{m.useHint}</p>
      <div>
        <Button type="button" busy={use.isPending} onClick={() => void run()}>
          {use.isPending ? m.using : m.use}
        </Button>
      </div>
      {result && (
        <p role="status" className="flex flex-wrap items-center gap-2">
          {result.text}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setParams({ tab: 'foods', food: result.id }, { replace: true })}
          >
            {m.openInCatalog}
          </Button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function ReferenceDetail({ food, citation }: { food: ReferenceFood; citation: string }) {
  const [all, setAll] = useState(false);
  const [quantity, setQuantity] = useState('100');
  const grams = readGrams(quantity);
  const highlights = REFERENCE_NUTRIENTS.filter((n) => n.highlight && !MAIN.includes(n.key)).map(
    (n) => n.key,
  );
  return (
    <Card aria-labelledby="reference-food-title" className="flex-[2_1_420px] gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="reference-food-title" className="text-heading font-semibold">
          {food.name}
        </h2>
        <p className="text-caption text-text-muted">
          {food.group} · {m.per100}
        </p>
      </div>
      <UseFood key={food.code} food={food} />
      <Field
        id="reference-quantity"
        label={m.quantity}
        hint={grams === null ? undefined : m.quantityHint}
        error={grams === null ? m.quantityInvalid : undefined}
      >
        <Input
          id="reference-quantity"
          inputMode="decimal"
          className="max-w-32"
          aria-invalid={grams === null}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </Field>
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">{m.mainTitle}</h3>
        <NutrientTable food={food} keys={MAIN} label={m.mainTitle} grams={grams} />
        <p className="text-caption text-text-muted">{m.carbohydrateNote}</p>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">{m.highlightTitle}</h3>
        <NutrientTable food={food} keys={highlights} label={m.highlightTitle} grams={grams} />
      </section>
      <div>
        <Button type="button" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? m.hideAll : m.showAll}
        </Button>
      </div>
      {all && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{m.allTitle}</h3>
          <NutrientTable
            food={food}
            keys={REFERENCE_NUTRIENTS.map((n) => n.key)}
            label={m.allTitle}
            grams={grams}
          />
        </section>
      )}
      <section className="flex flex-col gap-1 text-caption text-text-muted">
        <h3 className="font-semibold text-text">{m.legendTitle}</h3>
        <ul className="list-disc pl-5">
          {m.legend.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-2">{m.source(citation, food.code)}</p>
      </section>
    </Card>
  );
}
