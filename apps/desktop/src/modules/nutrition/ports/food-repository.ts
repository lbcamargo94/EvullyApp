import type { FoodDraft, Micronutrients, ReferenceDataset } from '@evully/domain';

export interface FoodRecord extends FoodDraft {
  id: string;
  /** Set when the food came from a reference table (README §9.10). */
  referenceSource: ReferenceDataset['source'] | null;
  referenceCode: string | null;
  /** Per the reference amount; null for foods typed by the user. */
  micronutrients: Micronutrients | null;
  createdAt: string;
  updatedAt: string;
}

/** Household catalog: not scoped by profile (README §6.1). */
export interface FoodRepository {
  /** Active foods ordered by name. */
  list(): Promise<FoodRecord[]>;
  findById(id: string): Promise<FoodRecord | null>;
  /** The active food taken from this reference food, if any (the oldest one). */
  findByReference(source: ReferenceDataset['source'], code: string): Promise<FoodRecord | null>;
  insert(food: FoodRecord): Promise<void>;
  update(food: FoodRecord): Promise<void>;
  /** Soft delete; false when there is no active food with this id. */
  softDelete(id: string, now: string): Promise<boolean>;
}
