import { z } from 'zod';

export const householdRoleSchema = z.enum(['owner', 'member']);

export const householdSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  role: householdRoleSchema,
});
export type Household = z.infer<typeof householdSchema>;

/** `GET /v1/me`: the signed-in account and its households (BACKEND.md §4.1). */
export const meSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
  households: z.array(householdSchema),
  /** When the account will be deleted for good, ISO 8601 UTC; null when not asked (BACKEND.md §6). */
  deletionDueAt: z.string().nullable(),
  /** The terms and privacy policy in force are not accepted yet (BACKEND.md §14). */
  consentPending: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;
