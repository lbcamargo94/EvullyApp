/** The signed-in account behind a request, resolved from its session (BACKEND.md §4.2). */
export interface Actor {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  /** ISO 8601 UTC while the account waits for deletion; null otherwise (BACKEND.md §6). */
  deletionDueAt: string | null;
  /** The terms version the account accepted; null when none (BACKEND.md §14). */
  consentVersion: string | null;
}
