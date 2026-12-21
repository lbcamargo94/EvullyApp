/** Password length accepted for an account (NIST SP 800-63B: length, no composition rules). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export const HOUSEHOLD_NAME_MAX = 60;

/** Role of an account in a household (BACKEND.md §4.1). */
export type HouseholdRole = 'owner' | 'member';

/** Lower-cased, trimmed e-mail used for comparisons. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Until the commercial launch, only listed e-mails may create an account
 * (README §29.3). An empty list lets nobody in.
 */
export function isSignupAllowed(email: string, allowlist: readonly string[]): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== '' && allowlist.some((allowed) => normalizeEmail(allowed) === normalized);
}

/** Name of the household created with the account: "Casa de <first name>". */
export function defaultHouseholdName(accountName: string): string {
  const first = accountName.trim().split(/\s+/)[0] ?? '';
  if (first === '') return 'Minha casa';
  return `Casa de ${first}`.slice(0, HOUSEHOLD_NAME_MAX);
}
