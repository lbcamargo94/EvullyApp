import type { ReferenceDataset } from '@evully/domain';

/** Read-only food composition table shipped with the app (README §9.10). */
export interface NutritionReferenceSource {
  dataset(): ReferenceDataset;
}
