import { isSignupAllowed, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@evully/domain';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { bearer } from 'better-auth/plugins/bearer';
import { emailOTP } from 'better-auth/plugins/email-otp';
import type { Kysely } from 'kysely';
import type { ApiConfig } from '../../../common/config';
import type { IdGenerator } from '../../../common/ports';
import type { Database } from '../../../database/schema';
import {
  passwordResetEmail,
  verificationEmail,
} from '../../notifications/application/account-emails';
import type { EmailMessage } from '../../notifications/ports/email-sender';
import { googleIdTokenVerifier, type GoogleIdTokenVerifier } from './google-id-token';

/** Injection token of the Better Auth instance. */
export const AUTH = Symbol('Auth');

/** Injection token of the Google ID token verifier tests provide; null in production. */
export const GOOGLE_ID_TOKEN = Symbol('GoogleIdToken');

/** Header the API sets from the socket address; any client value is replaced. */
export const CLIENT_IP_HEADER = 'x-evully-client-ip';

const CODE_MINUTES = 10;

/**
 * Endpoints left out: passwordless sign-in, link-based verification and reset
 * (the apps use codes), e-mail change, account deletion (our own flow
 * in the privacy module), user updates, and the browser redirect of social sign-in (the
 * desktop sends Google's ID token instead).
 */
const DISABLED_PATHS = [
  '/sign-in/email-otp',
  '/send-verification-email',
  '/verify-email',
  '/request-password-reset',
  '/reset-password',
  '/reset-password/:token',
  '/forget-password/email-otp',
  '/email-otp/request-email-change',
  '/email-otp/change-email',
  '/change-email',
  '/update-user',
  '/delete-user',
  '/delete-user/callback',
  '/list-accounts',
  '/unlink-account',
  '/link-social',
  // Matched literally, so the provider is named.
  '/callback/google',
];

const timestamps = { createdAt: 'created_at', updatedAt: 'updated_at' };

const EMAIL_PATTERN = /[^\s@]+@[^\s@]+/g;

/** Better Auth messages without e-mail addresses (SECURITY.md §4.2). */
export function redactEmails(message: string): string {
  return message.replace(EMAIL_PATTERN, '[e-mail]');
}

export interface AuthDependencies {
  config: ApiConfig;
  db: Kysely<Database>;
  ids: IdGenerator;
  /** Sends without blocking the response (timing attacks, Better Auth docs). */
  sendEmail: (message: EmailMessage) => void;
  /** Warnings and errors only; extra arguments (errors, objects) are dropped. */
  log: (level: 'warn' | 'error', message: string) => void;
  onAccountCreated: (account: { id: string; name: string }) => Promise<void>;
  /** Replaces Google's public keys in tests; production fetches them from Google. */
  googleIdToken?: GoogleIdTokenVerifier;
}

function signupNotAllowed(): APIError {
  return new APIError('FORBIDDEN', {
    code: 'SIGNUP_NOT_ALLOWED',
    message: 'Sign-up is limited to invited e-mails.',
  });
}

/**
 * Google through its ID token only (BACKEND.md §6). The client secret is not
 * needed: the API never exchanges codes. An account with the same verified
 * e-mail is linked (Better Auth requires both e-mails verified).
 */
function socialProviders(deps: AuthDependencies) {
  const clientId = deps.config.GOOGLE_CLIENT_ID;
  if (!clientId) return {};
  const verify = deps.googleIdToken ?? googleIdTokenVerifier(clientId);
  return {
    google: {
      clientId,
      clientSecret: '',
      verifyIdToken: (token: string, nonce?: string) => verify(token, nonce),
    },
  };
}

/** Better Auth configured for the Evully API (BACKEND.md §6, SECURITY.md §4). */
export function createAuth(deps: AuthDependencies) {
  const { config } = deps;
  const allowlist = config.SIGNUP_ALLOWLIST;
  return betterAuth({
    appName: 'Evully',
    baseURL: config.API_PUBLIC_URL,
    basePath: '/v1/auth',
    secret: config.AUTH_SECRET,
    database: { db: deps.db, type: 'postgres', transaction: true },
    telemetry: { enabled: false },
    logger: {
      level: 'warn',
      log: (level, message) => {
        if (level === 'warn' || level === 'error') deps.log(level, redactEmails(message));
      },
    },
    disabledPaths: DISABLED_PATHS,
    socialProviders: socialProviders(deps),
    advanced: {
      database: { generateId: () => deps.ids.next() },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    user: {
      modelName: 'users',
      fields: { emailVerified: 'email_verified', ...timestamps },
      // Read with every session, so the sync can refuse an account waiting
      // for deletion or without the terms accepted; only the privacy module
      // writes them (BACKEND.md §6, §14).
      additionalFields: {
        consentVersion: {
          type: 'string',
          required: false,
          input: false,
          fieldName: 'consent_version',
        },
        deletionDueAt: {
          type: 'date',
          required: false,
          input: false,
          fieldName: 'deletion_due_at',
        },
      },
    },
    session: {
      modelName: 'sessions',
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
        ...timestamps,
      },
    },
    account: {
      modelName: 'auth_accounts',
      fields: {
        userId: 'user_id',
        accountId: 'account_id',
        providerId: 'provider_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        ...timestamps,
      },
    },
    verification: {
      modelName: 'verifications',
      fields: { expiresAt: 'expires_at', ...timestamps },
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      modelName: 'rate_limits',
      fields: { lastRequest: 'last_request' },
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 5 },
        '/sign-in/social': { window: 60, max: 5 },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
    },
    plugins: [
      // Desktop and mobile send `Authorization: Bearer <token>`; the token comes
      // in the `set-auth-token` header of the sign-in. Only signed tokens count.
      bearer({ requireSignature: true }),
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        disableSignUp: true,
        sendVerificationOnSignUp: true,
        overrideDefaultEmailVerification: true,
        sendVerificationOTP: ({ email, otp, type }) => {
          if (type === 'email-verification') {
            deps.sendEmail(verificationEmail(email, otp, CODE_MINUTES));
          } else if (type === 'forget-password') {
            deps.sendEmail(passwordResetEmail(email, otp, CODE_MINUTES));
          }
          return Promise.resolve();
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware((ctx) => {
        const email: unknown = ctx.body?.email;
        if (ctx.path === '/sign-up/email' && !isSignupAllowed(String(email ?? ''), allowlist)) {
          throw signupNotAllowed();
        }
        if (ctx.path === '/sign-in/social' && !ctx.body?.idToken) {
          throw new APIError('BAD_REQUEST', {
            code: 'ID_TOKEN_REQUIRED',
            message: 'Social sign-in takes an ID token.',
          });
        }
        return Promise.resolve();
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Google sign-up and defense in depth for any other way of creating a user.
          before: (user) => {
            if (!isSignupAllowed(user.email, allowlist)) throw signupNotAllowed();
            return Promise.resolve();
          },
          after: (user) => deps.onAccountCreated({ id: user.id, name: user.name }),
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
