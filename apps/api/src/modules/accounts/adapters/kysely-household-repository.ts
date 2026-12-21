import type { Kysely } from 'kysely';
import type { Database } from '../../../database/schema';
import type {
  FirstHousehold,
  HouseholdMembership,
  HouseholdRepository,
} from '../ports/household-repository';

export class KyselyHouseholdRepository implements HouseholdRepository {
  constructor(private readonly db: Kysely<Database>) {}

  listForUser(userId: string): Promise<HouseholdMembership[]> {
    return this.db
      .selectFrom('household_members as m')
      .innerJoin('households as h', 'h.id', 'm.household_id')
      .select(['h.id', 'h.name', 'm.role'])
      .where('m.user_id', '=', userId)
      .where('h.deleted_at', 'is', null)
      .orderBy('h.created_at')
      .orderBy('h.id')
      .execute();
  }

  createFirst(household: FirstHousehold): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      // Locks the account row so concurrent calls run one after the other.
      const owner = await trx
        .selectFrom('users')
        .select('id')
        .where('id', '=', household.ownerId)
        .forUpdate()
        .executeTakeFirst();
      if (!owner) return false;
      const existing = await trx
        .selectFrom('household_members')
        .select('household_id')
        .where('user_id', '=', household.ownerId)
        .executeTakeFirst();
      if (existing) return false;
      await trx
        .insertInto('households')
        .values({
          id: household.id,
          name: household.name,
          created_at: household.now,
          updated_at: household.now,
          deleted_at: null,
        })
        .execute();
      await trx
        .insertInto('household_members')
        .values({
          household_id: household.id,
          user_id: household.ownerId,
          role: 'owner',
          created_at: household.now,
        })
        .execute();
      return true;
    });
  }
}
