/**
 * Attempts per account on the sign-in and e-mail code routes, on top of the
 * per-IP limits (SECURITY.md §4.2): holds an attack spread over many IPs
 * against one account.
 */
export const ACCOUNT_ATTEMPT_WINDOW_SECONDS = 15 * 60;
export const ACCOUNT_ATTEMPT_MAX = 10;

/** The count of attempts after this one, given the stored window (ms since epoch). */
export function nextAttemptCount(
  stored: { count: number; lastRequest: number } | null,
  nowMs: number,
): number {
  if (stored === null) return 1;
  const expired = nowMs - stored.lastRequest >= ACCOUNT_ATTEMPT_WINDOW_SECONDS * 1000;
  return expired ? 1 : stored.count + 1;
}

/** Whether an attempt with this count is refused. */
export function isAccountThrottled(count: number): boolean {
  return count > ACCOUNT_ATTEMPT_MAX;
}
