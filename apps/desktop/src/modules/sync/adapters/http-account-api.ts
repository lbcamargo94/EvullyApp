import {
  accountDeletionSchema,
  accountExportSchema,
  accountProfileSchema,
  meSchema,
  profileConnectionSchema,
  syncPullResultSchema,
  syncPushResultSchema,
  type AccountExport,
  type AccountProfile,
  type AccountResetPasswordInput,
  type AccountSignUpInput,
  type AccountVerifyInput,
  type Me,
  type RegisterDeviceInput,
  type SyncPullResult,
  type SyncPushInput,
  type SyncPushResult,
} from '@evully/contracts';
import { ConflictError, ValidationError, type DomainError } from '@evully/domain';
import { z } from 'zod';
import type { AccountApi } from '../ports/account-ports';

/** `fetch` from main (Electron `net.fetch`); tests pass a fake. */
export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 15_000;

/** Error bodies: Better Auth's `{ code, message }` on `/v1/auth`, ProblemDetails elsewhere. */
const errorBodySchema = z.object({ code: z.string().max(100).optional() }).loose();

type Call = 'sign-in' | 'google' | 'public' | 'session';

const CODE_ERRORS: Record<string, string> = {
  SIGNUP_NOT_ALLOWED: 'account.signup_not_allowed',
  EMAIL_NOT_VERIFIED: 'account.email_not_verified',
  INVALID_OTP: 'account.invalid_code',
  OTP_EXPIRED: 'account.code_expired',
  TOO_MANY_ATTEMPTS: 'account.code_expired',
  PASSWORD_TOO_SHORT: 'account.invalid_password',
  PASSWORD_TOO_LONG: 'account.invalid_password',
  INVALID_EMAIL: 'account.invalid_email',
  // Google's e-mail matches an account Google has not confirmed it for.
  OAUTH_LINK_ERROR: 'account.google_link_refused',
  'profile.not_found': 'account.profile_not_found',
  'device.not_found': 'account.device_not_found',
  'sync.invalid_reference': 'account.sync_refused',
  'sync.wrong_profile': 'account.sync_refused',
  'account.deletion_code_invalid': 'account.deletion_code_invalid',
  'account.consent_outdated': 'account.consent_outdated',
};

const CONFLICTS: Record<string, string> = {
  'profile.taken': 'account.profile_taken',
  'device.taken': 'account.device_taken',
  'sync.record_taken': 'account.sync_refused',
  'account.deletion_pending': 'account.deletion_pending',
  'account.deletion_code_wait': 'account.deletion_code_wait',
  'account.deletion_not_found': 'account.deletion_not_found',
  'account.consent_pending': 'account.consent_pending',
};

/** Maps an API failure to a stable `account.*` code; messages never carry user data. */
function errorOf(status: number, code: string | undefined, call: Call): DomainError {
  const conflict = code ? CONFLICTS[code] : undefined;
  if (conflict) return new ConflictError(conflict, 'Account conflict');
  const mapped = code ? CODE_ERRORS[code] : undefined;
  if (mapped) return new ValidationError(mapped, 'Account request refused');
  if (status === 429) return new ValidationError('account.rate_limited', 'Too many attempts');
  if (status === 401) return unauthorized(call);
  return new ValidationError('account.server_error', `Server answered ${status}`);
}

function unauthorized(call: Call): DomainError {
  if (call === 'sign-in') {
    return new ValidationError('account.invalid_credentials', 'Wrong e-mail or password');
  }
  if (call === 'google') return new ValidationError('account.google_failed', 'Google refused');
  return new ValidationError('account.session_expired', 'Session expired');
}

/** Parses an answer; a malformed one becomes a code, never a ZodError with its values in the log. */
async function bodyOf<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ValidationError('account.server_error', 'Unexpected answer');
  return parsed.data;
}

/**
 * The Evully API over HTTP (BACKEND.md §6, §7.2), called from main only. The
 * token goes in the `Authorization` header; bodies with passwords are never
 * logged, and errors carry only a code.
 */
export class HttpAccountApi implements AccountApi {
  constructor(
    private readonly baseUrl: string,
    private readonly fetch: HttpFetch,
  ) {}

  private async request(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    call: Call,
    body?: object,
    token?: string,
    extraHeaders: Record<string, string> = {},
  ): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json', ...extraHeaders };
    if (body) headers['content-type'] = 'application/json';
    if (token) headers['authorization'] = `Bearer ${token}`;
    let response: Response;
    try {
      const init: RequestInit = { method, headers, signal: AbortSignal.timeout(TIMEOUT_MS) };
      if (body) init.body = JSON.stringify(body);
      response = await this.fetch(new URL(path, this.baseUrl).toString(), init);
    } catch {
      throw new ValidationError('account.unreachable', 'Server unreachable');
    }
    if (response.ok) return response;
    const parsed = errorBodySchema.safeParse(await response.json().catch(() => null));
    throw errorOf(response.status, parsed.success ? parsed.data.code : undefined, call);
  }

  async signUp({ name, email, password }: AccountSignUpInput): Promise<void> {
    await this.request('POST', '/v1/auth/sign-up/email', 'public', { name, email, password });
  }

  async sendVerificationCode(email: string): Promise<void> {
    await this.request('POST', '/v1/auth/email-otp/send-verification-otp', 'public', {
      email,
      type: 'email-verification',
    });
  }

  async verifyEmail({ email, code }: AccountVerifyInput): Promise<void> {
    await this.request('POST', '/v1/auth/email-otp/verify-email', 'public', { email, otp: code });
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.request('POST', '/v1/auth/email-otp/request-password-reset', 'public', { email });
  }

  async resetPassword({ email, code, password }: AccountResetPasswordInput): Promise<void> {
    await this.request('POST', '/v1/auth/email-otp/reset-password', 'public', {
      email,
      otp: code,
      password,
    });
  }

  async signIn(email: string, password: string): Promise<string> {
    const response = await this.request('POST', '/v1/auth/sign-in/email', 'sign-in', {
      email,
      password,
    });
    const token = response.headers.get('set-auth-token');
    if (!token) throw new ValidationError('account.server_error', 'Sign-in without a token');
    return token;
  }

  async signInWithGoogle(idToken: string, nonce: string): Promise<string> {
    const response = await this.request('POST', '/v1/auth/sign-in/social', 'google', {
      provider: 'google',
      idToken: { token: idToken, nonce },
    });
    const token = response.headers.get('set-auth-token');
    if (!token) throw new ValidationError('account.server_error', 'Sign-in without a token');
    return token;
  }

  async me(token: string): Promise<Me> {
    const response = await this.request('GET', '/v1/me', 'session', undefined, token);
    return bodyOf(response, meSchema);
  }

  async registerDevice(token: string, deviceId: string, device: RegisterDeviceInput) {
    await this.request('PUT', `/v1/devices/${deviceId}`, 'session', device, token);
  }

  async connectProfile(token: string, profileId: string, householdId: string): Promise<string> {
    const response = await this.request(
      'PUT',
      `/v1/profiles/${profileId}/connection`,
      'session',
      { householdId },
      token,
    );
    return (await bodyOf(response, profileConnectionSchema)).connectedAt;
  }

  async signOut(token: string): Promise<void> {
    await this.request('POST', '/v1/auth/sign-out', 'session', {}, token);
  }

  async listProfiles(token: string): Promise<AccountProfile[]> {
    const response = await this.request('GET', '/v1/profiles', 'session', undefined, token);
    return bodyOf(response, accountProfileSchema.array());
  }

  async push(token: string, input: SyncPushInput, idempotencyKey: string): Promise<SyncPushResult> {
    const response = await this.request('POST', '/v1/sync/push', 'session', input, token, {
      'idempotency-key': idempotencyKey,
    });
    return bodyOf(response, syncPushResultSchema);
  }

  async pull(token: string, profileId: string, cursor: number): Promise<SyncPullResult> {
    const query = new URLSearchParams({ profileId, cursor: String(cursor) });
    const response = await this.request(
      'GET',
      `/v1/sync/pull?${query}`,
      'session',
      undefined,
      token,
    );
    return bodyOf(response, syncPullResultSchema);
  }

  async exportAccount(token: string): Promise<AccountExport> {
    const response = await this.request('GET', '/v1/account/export', 'session', undefined, token);
    return bodyOf(response, accountExportSchema);
  }

  async sendDeletionCode(token: string): Promise<void> {
    await this.request('POST', '/v1/account/deletion/code', 'session', {}, token);
  }

  async confirmDeletion(token: string, code: string): Promise<string> {
    const response = await this.request('POST', '/v1/account/deletion', 'session', { code }, token);
    return (await bodyOf(response, accountDeletionSchema)).dueAt;
  }

  async cancelDeletion(token: string): Promise<void> {
    await this.request('DELETE', '/v1/account/deletion', 'session', undefined, token);
  }

  async acceptConsent(token: string, version: string): Promise<void> {
    await this.request('POST', '/v1/account/consents', 'session', { version }, token);
  }
}
