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
});
export type Me = z.infer<typeof meSchema>;
