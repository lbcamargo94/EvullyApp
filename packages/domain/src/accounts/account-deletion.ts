import { ValidationError } from '../errors';

/** Days between the deletion request and the permanent deletion (BACKEND.md §6). */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;

/** The code that confirms a deletion: 6 digits, by e-mail (BACKEND.md §6). */
export const DELETION_CODE_LENGTH = 6;
export const DELETION_CODE_MINUTES = 10;
export const DELETION_CODE_ATTEMPTS = 5;
/** A new code is sent at most once per this many seconds. */
export const DELETION_CODE_RESEND_SECONDS = 60;

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** When an account asked to be deleted at `requestedAt` (ISO UTC) is deleted for good. */
export function accountDeletionDueAt(requestedAt: string): string {
  return new Date(Date.parse(requestedAt) + ACCOUNT_DELETION_GRACE_DAYS * DAY_MS).toISOString();
}

/** When a code sent at `sentAt` (ISO UTC) stops working. */
export function deletionCodeExpiresAt(sentAt: string): string {
  return new Date(Date.parse(sentAt) + DELETION_CODE_MINUTES * MINUTE_MS).toISOString();
}

/** Whether another code may be sent, given when the last one was (ISO UTC). */
export function canResendDeletionCode(lastSentAt: string | null, now: string): boolean {
  if (lastSentAt === null) return true;
  return Date.parse(now) - Date.parse(lastSentAt) >= DELETION_CODE_RESEND_SECONDS * 1000;
}

export interface SentDeletionCode {
  /** ISO 8601 UTC. */
  expiresAt: string;
  attempts: number;
}

/**
 * Refuses a code that cannot be tried any more: none sent, expired, or out of
 * attempts. Every code is `account.deletion_code_invalid`, so the answer never
 * tells which.
 */
export function assertDeletionCodeUsable(code: SentDeletionCode | null, now: string): void {
  if (
    code === null ||
    Date.parse(now) >= Date.parse(code.expiresAt) ||
    code.attempts >= DELETION_CODE_ATTEMPTS
  ) {
    throw new ValidationError('account.deletion_code_invalid', 'Invalid or expired code');
  }
}
