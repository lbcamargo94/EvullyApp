import type { HouseholdRole } from '@evully/domain';

export interface HouseholdMembership {
  id: string;
  name: string;
  role: HouseholdRole;
}

export interface FirstHousehold {
  id: string;
  name: string;
  ownerId: string;
  /** ISO 8601 UTC. */
  now: string;
}

export interface HouseholdRepository {
  /** Active households of one account, oldest first. */
  listForUser(userId: string): Promise<HouseholdMembership[]>;
  /**
   * Creates the household with the account as owner, only while the account
   * belongs to none; concurrent calls for one account are serialized.
   * Returns whether it created one.
   */
  createFirst(household: FirstHousehold): Promise<boolean>;
}

export const HOUSEHOLD_REPOSITORY = Symbol('HouseholdRepository');
