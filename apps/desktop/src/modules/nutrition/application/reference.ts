import {
  assertUniqueFood,
  NotFoundError,
  referenceFoodDraft,
  referenceMicronutrients,
  type ReferenceDataset,
} from '@evully/domain';
import type { Clock, IdGenerator } from '../../shared/ports';
import type { FoodRecord, FoodRepository } from '../ports/food-repository';
import type { NutritionReferenceSource } from '../ports/reference-source';

/**
 * The TACO table for "Composição" (README §9.10). Not personal data: the same
 * for every profile, read-only, and never in the backup or the transfer.
 */
export class GetReferenceDataset {
  constructor(private readonly reference: NutritionReferenceSource) {}

  execute(): ReferenceDataset {
    return this.reference.dataset();
  }
}

/**
 * "Usar este alimento" (README §9.10): the catalog item for a reference food,
 * per 100 g with the source and code. A food already in the catalog is
 * returned as it is, never duplicated.
 */
export class UseReferenceFood {
  constructor(
    private readonly reference: NutritionReferenceSource,
    private readonly foods: FoodRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ code }: { code: string }): Promise<{ food: FoodRecord; created: boolean }> {
    const dataset = this.reference.dataset();
    const reference = dataset.foods.find((f) => f.code === code);
    if (!reference) throw new NotFoundError('reference.not_found', 'Reference food not found');

    const existing = await this.foods.findByReference(dataset.source, code);
    if (existing) return { food: existing, created: false };

    const draft = referenceFoodDraft(reference, dataset.source);
    assertUniqueFood(draft, await this.foods.list());
    const now = this.clock.nowIso();
    const food: FoodRecord = {
      ...draft,
      id: this.ids.next(),
      referenceSource: dataset.source,
      referenceCode: code,
      micronutrients: referenceMicronutrients(reference),
      createdAt: now,
      updatedAt: now,
    };
    await this.foods.insert(food);
    return { food, created: true };
  }
}
