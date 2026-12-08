import { useFoods } from '@evully/app-core';
import type { FoodDto } from '@evully/contracts';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { FoodForm } from './food-form';
import { FoodList } from './food-list';
import { foodMessages as m } from './messages.pt-BR';

/**
 * Household food catalog (README §9.2, §9.5); a tab of the Diet screen.
 * `?food=<id>` opens that food for editing ("Ver em Alimentos", README §9.10).
 */
export function FoodsCatalog() {
  const { data: foods = [] } = useFoods();
  const [params, setParams] = useSearchParams();
  const [chosen, setChosen] = useState<FoodDto | null>(null);
  const requested = foods.find((f) => f.id === params.get('food')) ?? null;
  const editing = chosen ?? requested;
  const edit = (food: FoodDto | null) => {
    setChosen(food);
    if (params.has('food')) setParams({ tab: 'foods' }, { replace: true });
  };
  return (
    <>
      <p className="max-w-3xl text-text-muted">{m.subtitle}</p>
      <div className="flex flex-wrap items-start gap-6">
        <FoodForm key={editing?.id ?? 'new'} editing={editing} onDone={() => edit(null)} />
        <FoodList foods={foods} onEdit={edit} />
      </div>
    </>
  );
}
