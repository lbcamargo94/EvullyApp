import { defaultHouseholdName } from '@evully/domain';
import type { Clock, IdGenerator } from '../../../common/ports';
import type { HouseholdRepository } from '../ports/household-repository';

/** Every account belongs to at least one household, created with it (BACKEND.md §4.1). */
export class EnsureHousehold {
  constructor(
    private readonly households: HouseholdRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(account: { id: string; name: string }): Promise<void> {
    await this.households.createFirst({
      id: this.ids.next(),
      name: defaultHouseholdName(account.name),
      ownerId: account.id,
      now: this.clock.nowIso(),
    });
  }
}
