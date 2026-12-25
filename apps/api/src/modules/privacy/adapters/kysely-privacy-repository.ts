import type { Kysely } from 'kysely';
import type { Database } from '../../../database/schema';
import type {
  AccountRecord,
  ConsentEntry,
  DeletionCodeRecord,
  PrivacyRepository,
} from '../ports/privacy-repository';

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

/** Better Auth's e-mail codes are stored as `<type>-otp-<e-mail>` (plugin email OTP). */
const OTP_TYPES = ['sign-in', 'email-verification', 'forget-password', 'change-email'];

export class KyselyPrivacyRepository implements PrivacyRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async account(userId: string): Promise<AccountRecord | null> {
    const row = await this.db
      .selectFrom('users')
      .select(['id', 'name', 'email', 'created_at', 'deletion_due_at'])
      .where('id', '=', userId)
      .executeTakeFirst();
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      createdAt: iso(row.created_at),
      deletionDueAt: row.deletion_due_at === null ? null : iso(row.deletion_due_at),
    };
  }

  async consents(userId: string): Promise<ConsentEntry[]> {
    const rows = await this.db
      .selectFrom('consent_records')
      .select(['id', 'document', 'version', 'accepted_at'])
      .where('user_id', '=', userId)
      .orderBy('accepted_at')
      .orderBy('document')
      .execute();
    return rows.map((row) => ({
      id: row.id,
      document: row.document,
      version: row.version,
      acceptedAt: iso(row.accepted_at),
    }));
  }

  async acceptConsent(userId: string, version: string, entries: ConsentEntry[]): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('consent_records')
        .values(
          entries.map((entry) => ({
            id: entry.id,
            user_id: userId,
            document: entry.document,
            version: entry.version,
            accepted_at: entry.acceptedAt,
          })),
        )
        .onConflict((oc) => oc.columns(['user_id', 'document', 'version']).doNothing())
        .execute();
      await trx
        .updateTable('users')
        .set({ consent_version: version })
        .where('id', '=', userId)
        .execute();
    });
  }

  async findCode(userId: string): Promise<DeletionCodeRecord | null> {
    const row = await this.db
      .selectFrom('account_deletion_codes')
      .select(['code_hash', 'sent_at', 'expires_at', 'attempts'])
      .where('user_id', '=', userId)
      .executeTakeFirst();
    if (!row) return null;
    return {
      codeHash: row.code_hash,
      sentAt: iso(row.sent_at),
      expiresAt: iso(row.expires_at),
      attempts: row.attempts,
    };
  }

  async saveCode(userId: string, code: DeletionCodeRecord): Promise<void> {
    const values = {
      code_hash: code.codeHash,
      sent_at: code.sentAt,
      expires_at: code.expiresAt,
      attempts: code.attempts,
    };
    await this.db
      .insertInto('account_deletion_codes')
      .values({ user_id: userId, ...values })
      .onConflict((oc) => oc.column('user_id').doUpdateSet(values))
      .execute();
  }

  async countAttempt(userId: string): Promise<void> {
    await this.db
      .updateTable('account_deletion_codes')
      .set((eb) => ({ attempts: eb('attempts', '+', 1) }))
      .where('user_id', '=', userId)
      .execute();
  }

  async schedule(userId: string, requestedAt: string, dueAt: string): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('users')
        .set({ deletion_requested_at: requestedAt, deletion_due_at: dueAt })
        .where('id', '=', userId)
        .execute();
      await trx.deleteFrom('account_deletion_codes').where('user_id', '=', userId).execute();
      await trx.deleteFrom('sessions').where('user_id', '=', userId).execute();
    });
  }

  async cancel(userId: string): Promise<boolean> {
    const result = await this.db
      .updateTable('users')
      .set({ deletion_requested_at: null, deletion_due_at: null })
      .where('id', '=', userId)
      .where('deletion_due_at', 'is not', null)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  async due(now: string, limit: number): Promise<string[]> {
    const rows = await this.db
      .selectFrom('users')
      .select('id')
      .where('deletion_due_at', '<=', new Date(now))
      .orderBy('deletion_due_at')
      .orderBy('id')
      .limit(limit)
      .execute();
    return rows.map((row) => row.id);
  }

  purge(userId: string, now: string): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      // Locks the account, so a cancel in the same instant waits for this.
      const account = await trx
        .selectFrom('users')
        .select('email')
        .where('id', '=', userId)
        .where('deletion_due_at', '<=', new Date(now))
        .forUpdate()
        .executeTakeFirst();
      if (!account) return false;
      // Records, conflicts and receipts go with their profile (cascade).
      await trx.deleteFrom('profiles').where('owner_user_id', '=', userId).execute();
      const memberships = await trx
        .selectFrom('household_members')
        .select('household_id')
        .where('user_id', '=', userId)
        .execute();
      await trx.deleteFrom('household_members').where('user_id', '=', userId).execute();
      const households = memberships.map((row) => row.household_id);
      if (households.length > 0) {
        await trx
          .deleteFrom('households')
          .where('id', 'in', households)
          .where(({ not, exists, selectFrom }) =>
            not(
              exists(
                selectFrom('household_members as m')
                  .select('m.user_id')
                  .whereRef('m.household_id', '=', 'households.id'),
              ),
            ),
          )
          .execute();
      }
      await trx
        .deleteFrom('verifications')
        .where(
          'identifier',
          'in',
          OTP_TYPES.map((type) => `${type}-otp-${account.email}`),
        )
        .execute();
      // Sessions, devices, sign-in methods and the deletion code go with the account (cascade).
      await trx.deleteFrom('users').where('id', '=', userId).execute();
      return true;
    });
  }
}
