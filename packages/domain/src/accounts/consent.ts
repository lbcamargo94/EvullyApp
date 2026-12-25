import { ValidationError } from '../errors';

/**
 * Version of the terms of use and privacy policy in force (README §27,
 * BACKEND.md §14). A new version asks every account to accept again.
 */
export const LEGAL_VERSION = '2026-12-24';

/** Documents an account accepts together. */
export const LEGAL_DOCUMENTS = ['terms', 'privacy'] as const;
export type LegalDocument = (typeof LEGAL_DOCUMENTS)[number];

/** Whether an account that accepted `acceptedVersion` (null: never) must accept again. */
export function isConsentPending(acceptedVersion: string | null): boolean {
  return acceptedVersion !== LEGAL_VERSION;
}

/** Only the version in force can be accepted. */
export function assertCurrentLegalVersion(version: string): void {
  if (version !== LEGAL_VERSION) {
    throw new ValidationError('account.consent_outdated', 'Outdated terms version');
  }
}
