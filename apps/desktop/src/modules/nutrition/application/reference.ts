import type { ReferenceDataset } from '@evully/domain';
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
