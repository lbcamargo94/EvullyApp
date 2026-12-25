import { z } from 'zod';
import { householdSchema } from './accounts';
import { syncNoticeSchema, syncPulledChangeSchema } from './sync-protocol';

// Data subject rights on the API (BACKEND.md §6, §14).

/** `POST /v1/account/deletion`: confirms the deletion with the code sent by e-mail. */
export const accountDeletionConfirmSchema = z.strictObject({
  code: z.string().regex(/^\d{6}$/),
});
export type AccountDeletionConfirm = z.infer<typeof accountDeletionConfirmSchema>;

/** The scheduled deletion of the account. */
export const accountDeletionSchema = z.strictObject({
  /** ISO 8601 UTC. */
  dueAt: z.string(),
});
export type AccountDeletion = z.infer<typeof accountDeletionSchema>;

/** `POST /v1/account/consents`: accepts the terms of use and the privacy policy. */
export const consentInputSchema = z.strictObject({
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type ConsentInput = z.infer<typeof consentInputSchema>;

export const consentRecordSchema = z.strictObject({
  document: z.enum(['terms', 'privacy']),
  version: z.string(),
  /** ISO 8601 UTC. */
  acceptedAt: z.string(),
});
export type ConsentRecord = z.infer<typeof consentRecordSchema>;

export const ACCOUNT_EXPORT_FORMAT = 'evully-account-export';

/**
 * `GET /v1/account/export`: everything the server keeps about the account
 * (LGPD art. 18). Records use the sync format (BACKEND.md §7.3).
 */
export const accountExportSchema = z.strictObject({
  format: z.literal(ACCOUNT_EXPORT_FORMAT),
  version: z.literal(1),
  /** ISO 8601 UTC. */
  exportedAt: z.string(),
  account: z.strictObject({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    /** ISO 8601 UTC. */
    createdAt: z.string(),
    /** ISO 8601 UTC; null when no deletion was asked. */
    deletionDueAt: z.string().nullable(),
  }),
  households: z.array(householdSchema),
  consents: z.array(consentRecordSchema),
  profiles: z.array(
    z.strictObject({
      profileId: z.uuid(),
      householdId: z.uuid(),
      /** ISO 8601 UTC. */
      connectedAt: z.string(),
      records: z.array(syncPulledChangeSchema),
      /** Edits another device's change replaced (BACKEND.md §7.4). */
      notices: z.array(syncNoticeSchema),
    }),
  ),
});
export type AccountExport = z.infer<typeof accountExportSchema>;
