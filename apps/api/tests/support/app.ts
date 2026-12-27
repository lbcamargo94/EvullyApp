import { LEGAL_VERSION } from '@evully/domain';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
import type { ApiConfig } from '../../src/common/config';
import type { Clock } from '../../src/common/ports';
import { createApp } from '../../src/create-app';
import { createDatabase } from '../../src/database/connection';
import { migrateToLatest } from '../../src/database/migrator';
import { googleIdTokenVerifier } from '../../src/modules/auth/adapters/google-id-token';
import type { EmailMessage, EmailSender } from '../../src/modules/notifications/ports/email-sender';

export const ALLOWED = [
  'ana@example.com',
  'bia@example.com',
  'carla@example.com',
  'dora@example.com',
  'eva@example.com',
  'fabi@example.com',
  'gil@example.com',
];

export const GOOGLE_CLIENT_ID = 'evully-test.apps.googleusercontent.com';

export function testConfig(databaseUrl: string): ApiConfig {
  return {
    NODE_ENV: 'test',
    API_HOST: '127.0.0.1',
    API_PORT: 3000,
    API_PUBLIC_URL: 'http://127.0.0.1:3000',
    DATABASE_URL: databaseUrl,
    AUTH_SECRET: 'test-secret-with-at-least-32-characters!',
    SMTP_URL: 'smtp://127.0.0.1:1025',
    MAIL_FROM: 'Evully <no-reply@example.com>',
    SIGNUP_ALLOWLIST: ALLOWED,
    TRUST_PROXY: [],
    JOBS_ENABLED: false,
    GOOGLE_CLIENT_ID,
  };
}

/** Keeps every e-mail in memory instead of sending it. */
export class FakeEmail implements EmailSender {
  readonly sent: EmailMessage[] = [];

  send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  /** The last 6-digit code sent to an address. */
  lastCode(to: string): string {
    const message = this.sent.findLast((m) => m.to === to);
    const code = message?.text.match(/\b\d{6}\b/)?.[0];
    if (!code) throw new Error(`No code sent to ${to}`);
    return code;
  }
}

/** A clock the test moves by hand. */
export class MovingClock implements Clock {
  private now = Date.now();

  nowIso(): string {
    return new Date(this.now).toISOString();
  }

  advanceDays(days: number): void {
    this.now += days * 86_400_000;
  }

  advanceSeconds(seconds: number): void {
    this.now += seconds * 1000;
  }
}

export interface GoogleClaims {
  email: string;
  name?: string;
  emailVerified?: boolean;
  nonce?: string;
  sub?: string;
  audience?: string;
  issuer?: string;
  /** Seconds since the epoch; defaults to now. */
  issuedAt?: number;
}

/** Google's sign-in as the API sees it: ID tokens signed by a key pair of the test. */
export class FakeGoogle {
  private constructor(
    private readonly privateKey: PrivateKey,
    readonly publicJwk: JWK,
  ) {}

  static async create(): Promise<FakeGoogle> {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const publicJwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256' };
    return new FakeGoogle(privateKey, publicJwk);
  }

  /** The verifier the API uses, with this key instead of Google's. */
  verifier() {
    return googleIdTokenVerifier(GOOGLE_CLIENT_ID, createLocalJWKSet({ keys: [this.publicJwk] }));
  }

  idToken(claims: GoogleClaims): Promise<string> {
    const issuedAt = claims.issuedAt ?? Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: claims.email,
      email_verified: claims.emailVerified ?? true,
      name: claims.name ?? 'Google User',
      ...(claims.nonce ? { nonce: claims.nonce } : {}),
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(claims.issuer ?? 'https://accounts.google.com')
      .setAudience(claims.audience ?? GOOGLE_CLIENT_ID)
      .setSubject(claims.sub ?? `google-${claims.email}`)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 3600)
      .sign(this.privateKey);
  }
}

export async function startApp(
  databaseUrl: string,
  email: EmailSender = new FakeEmail(),
  google?: FakeGoogle,
  clock?: Clock,
  config: Partial<ApiConfig> = {},
): Promise<NestFastifyApplication> {
  const db = createDatabase(databaseUrl);
  try {
    await migrateToLatest(db);
  } finally {
    await db.destroy();
  }
  const app = await createApp(
    { ...testConfig(databaseUrl), ...config },
    {
      emailSender: email,
      googleIdToken: (google ?? (await FakeGoogle.create())).verifier(),
      ...(clock ? { clock } : {}),
    },
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

/** Accepts the terms in force, which the sync requires (BACKEND.md §14). */
export async function acceptTerms(app: NestFastifyApplication, token: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/v1/account/consents',
    payload: { version: LEGAL_VERSION },
    headers: { authorization: `Bearer ${token}` },
  });
  if (response.statusCode !== 204) throw new Error(`Consent failed: ${response.statusCode}`);
}
