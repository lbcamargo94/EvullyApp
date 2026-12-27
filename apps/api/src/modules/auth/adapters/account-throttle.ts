import { createHmac } from 'node:crypto';
import { isAccountThrottled, nextAttemptCount } from '@evully/domain';
import type { Kysely } from 'kysely';
import type { Clock, IdGenerator } from '../../../common/ports';
import type { Database } from '../../../database/schema';

/** Routes that take an e-mail and try a password or a code, or send a code. */
export const THROTTLED_AUTH_PATHS = new Set([
  '/v1/auth/sign-in/email',
  '/v1/auth/sign-up/email',
  '/v1/auth/email-otp/send-verification-otp',
  '/v1/auth/email-otp/verify-email',
  '/v1/auth/email-otp/request-password-reset',
  '/v1/auth/email-otp/reset-password',
]);

/**
 * Attempts per account, in Better Auth's `rate_limits` table under a key made
 * from an HMAC of the e-mail, so the address itself is never stored
 * (SECURITY.md §4.2). Fixed windows: an attacker cannot keep extending one.
 */
export class AccountThrottle {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly secret: string,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  /** Counts an attempt for `email`; false when it is over the limit. */
  async attempt(email: string): Promise<boolean> {
    const key = `account:${createHmac('sha256', this.secret)
      .update(email.trim().toLowerCase())
      .digest('base64url')}`;
    const now = Date.parse(this.clock.nowIso());
    return this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('rate_limits')
        .select(['count', 'last_request'])
        .where('key', '=', key)
        .forUpdate()
        .executeTakeFirst();
      const stored = row ? { count: row.count, lastRequest: Number(row.last_request) } : null;
      const count = nextAttemptCount(stored, now);
      // `last_request` keeps the start of the window.
      const start = count === 1 ? now : (stored?.lastRequest ?? now);
      await trx
        .insertInto('rate_limits')
        .values({ id: this.ids.next(), key, count, last_request: start })
        .onConflict((oc) => oc.column('key').doUpdateSet({ count, last_request: start }))
        .execute();
      return !isAccountThrottled(count);
    });
  }
}
