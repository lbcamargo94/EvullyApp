import { z } from 'zod';

// Accounts on the desktop and profile connection (README §29.3, BACKEND.md §7.2).

/** Where an installation runs (BACKEND.md §4.1, "Dispositivo"). */
export const devicePlatformSchema = z.enum(['desktop', 'web', 'android', 'ios']);
export type DevicePlatform = z.infer<typeof devicePlatformSchema>;

/** `PUT /v1/devices/{id}`: registers the installation, or refreshes it. */
export const registerDeviceInputSchema = z.strictObject({
  platform: devicePlatformSchema,
  name: z.string().trim().min(1).max(60),
});
export type RegisterDeviceInput = z.infer<typeof registerDeviceInputSchema>;

export const deviceSchema = z.strictObject({
  id: z.uuid(),
  platform: devicePlatformSchema,
  name: z.string(),
  /** ISO 8601 UTC. */
  lastSeenAt: z.string(),
});
export type Device = z.infer<typeof deviceSchema>;

/** `PUT /v1/profiles/{id}/connection`: the profile joins one of the account's households. */
export const connectProfileInputSchema = z.strictObject({ householdId: z.uuid() });
export type ConnectProfileInput = z.infer<typeof connectProfileInputSchema>;

/** A profile on the server: only ids and dates until its data syncs (alpha.4). */
export const profileConnectionSchema = z.strictObject({
  profileId: z.uuid(),
  householdId: z.uuid(),
  /** ISO 8601 UTC. */
  connectedAt: z.string(),
});
export type ProfileConnection = z.infer<typeof profileConnectionSchema>;

// Desktop IPC. The password goes to main once and is never stored; the
// session token never leaves main (SECURITY.md §4.3).

const accountEmail = z.string().trim().max(254).pipe(z.email('Informe um e-mail válido'));
/** Same limits as the API (domain PASSWORD_MIN_LENGTH and PASSWORD_MAX_LENGTH). */
const newPassword = z
  .string()
  .min(10, 'A senha precisa ter pelo menos 10 caracteres')
  .max(128, 'A senha pode ter até 128 caracteres');
const accountCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'O código tem 6 números');

export const accountSignUpInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Informe seu nome').max(80),
  email: accountEmail,
  password: newPassword,
});
export type AccountSignUpInput = z.infer<typeof accountSignUpInputSchema>;

export const accountEmailInputSchema = z.strictObject({ email: accountEmail });
export type AccountEmailInput = z.infer<typeof accountEmailInputSchema>;

export const accountVerifyInputSchema = z.strictObject({
  email: accountEmail,
  code: accountCode,
});
export type AccountVerifyInput = z.infer<typeof accountVerifyInputSchema>;

export const accountResetPasswordInputSchema = z.strictObject({
  email: accountEmail,
  code: accountCode,
  password: newPassword,
});
export type AccountResetPasswordInput = z.infer<typeof accountResetPasswordInputSchema>;

/** Signs in and connects the profile to the account. */
export const accountConnectInputSchema = z.strictObject({
  profileId: z.uuid(),
  email: accountEmail,
  password: z.string().min(1, 'Informe a senha').max(128),
});
export type AccountConnectInput = z.infer<typeof accountConnectInputSchema>;

export const accountStatusSchema = z.strictObject({
  /** The section exists in this build (development with `EVULLY_API_URL`). */
  available: z.boolean(),
  connection: z
    .strictObject({
      accountName: z.string(),
      accountEmail: z.string(),
      /** ISO 8601 UTC. */
      connectedAt: z.string(),
      /** Connected, but the token is gone (restored backup, other Windows user). */
      needsSignIn: z.boolean(),
    })
    .nullable(),
});
export type AccountStatus = z.infer<typeof accountStatusSchema>;
