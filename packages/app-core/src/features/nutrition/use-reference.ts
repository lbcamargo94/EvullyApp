import { searchReferenceFoods, type ReferenceDataset, type ReferenceFood } from '@evully/domain';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useEvullyClient } from '../../client-context';

/** The read-only TACO table (README §9.10): loaded once, the same for every profile. */
export function useReferenceDataset() {
  const client = useEvullyClient();
  return useQuery({
    queryKey: ['nutrition-reference'],
    queryFn: (): Promise<ReferenceDataset> => client.nutritionReference.dataset(),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** Search on the computer, as the person types; no request per key. */
export function useReferenceSearch(query: string, group: string | null): ReferenceFood[] {
  const { data } = useReferenceDataset();
  return useMemo(
    () => (data ? searchReferenceFoods(data.foods, { query, group }) : []),
    [data, query, group],
  );
}

export function useReferenceFood(code: string | null): ReferenceFood | null {
  const { data } = useReferenceDataset();
  return useMemo(
    () => (data && code ? (data.foods.find((f) => f.code === code) ?? null) : null),
    [data, code],
  );
}
