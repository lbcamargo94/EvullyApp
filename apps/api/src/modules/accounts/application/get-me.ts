import type { Me } from '@evully/contracts';
import { isConsentPending } from '@evully/domain';
import type { Actor } from '../../../common/actor';
import type { HouseholdRepository } from '../ports/household-repository';
import type { EnsureHousehold } from './ensure-household';

/** The signed-in account and only its own households (BACKEND.md §4.2). */
export class GetMe {
  constructor(
    private readonly households: HouseholdRepository,
    private readonly ensureHousehold: EnsureHousehold,
  ) {}

  async execute(actor: Actor): Promise<Me> {
    // Covers an account whose creation hook did not finish.
    await this.ensureHousehold.execute(actor);
    const households = await this.households.listForUser(actor.id);
    return {
      id: actor.id,
      name: actor.name,
      email: actor.email,
      emailVerified: actor.emailVerified,
      households,
      deletionDueAt: actor.deletionDueAt,
      consentPending: isConsentPending(actor.consentVersion),
    };
  }
}
