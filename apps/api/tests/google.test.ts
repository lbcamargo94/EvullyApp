import { meSchema } from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/database/connection';
import { FakeEmail, FakeGoogle, startApp, type GoogleClaims } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

const PASSWORD = 'correct horse battery';

let database: TestDatabase;
let app: NestFastifyApplication;
let google: FakeGoogle;
const email = new FakeEmail();
// Social sign-in allows 5 attempts a minute per address; each test uses its own.
let nextIp = 10;

beforeAll(async () => {
  database = await startDatabase();
  google = await FakeGoogle.create();
  app = await startApp(database.url, email, google);
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
});

function post(url: string, body: object, ip: string, headers: Record<string, string> = {}) {
  return app.inject({ method: 'POST', url, payload: body, headers, remoteAddress: ip });
}

function newIp(): string {
  return `10.0.3.${nextIp++}`;
}

async function signInWithGoogle(claims: GoogleClaims, nonce = 'nonce-of-this-sign-in') {
  const token = await google.idToken({ nonce, ...claims });
  return post(
    '/v1/auth/sign-in/social',
    { provider: 'google', idToken: { token, nonce } },
    newIp(),
  );
}

async function meOf(token: string) {
  const response = await app.inject({
    method: 'GET',
    url: '/v1/me',
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.statusCode).toBe(200);
  return meSchema.parse(response.json());
}

async function countUsers(address: string): Promise<number> {
  const db = createDatabase(database.url);
  try {
    const { rows } = await sql<{
      n: number;
    }>`select count(*)::int as n from users where email = ${address}`.execute(db);
    return rows[0]?.n ?? 0;
  } finally {
    await db.destroy();
  }
}

describe('Google sign-in (BACKEND.md §6)', () => {
  it('creates an invited account from a Google ID token, with its household', async () => {
    const response = await signInWithGoogle({ email: 'ana@example.com', name: 'Ana Souza' });
    expect(response.statusCode).toBe(200);
    const token = response.headers['set-auth-token'];
    expect(typeof token).toBe('string');
    const me = await meOf(String(token));
    expect(me).toMatchObject({ email: 'ana@example.com', name: 'Ana Souza' });
    expect(me.households).toHaveLength(1);

    const again = await signInWithGoogle({ email: 'ana@example.com', name: 'Ana Souza' });
    expect(again.statusCode).toBe(200);
    expect((await meOf(String(again.headers['set-auth-token']))).id).toBe(me.id);
  });

  it('refuses an e-mail that was not invited and creates nothing', async () => {
    const response = await signInWithGoogle({ email: 'stranger@example.com' });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: 'SIGNUP_NOT_ALLOWED' });
    expect(await countUsers('stranger@example.com')).toBe(0);
  });

  it('links Google to an account with the same confirmed e-mail', async () => {
    const ip = newIp();
    await post(
      '/v1/auth/sign-up/email',
      { email: 'bia@example.com', password: PASSWORD, name: 'Bia' },
      ip,
    );
    await post(
      '/v1/auth/email-otp/verify-email',
      { email: 'bia@example.com', otp: email.lastCode('bia@example.com') },
      ip,
    );
    const byPassword = await post(
      '/v1/auth/sign-in/email',
      { email: 'bia@example.com', password: PASSWORD },
      ip,
    );
    const passwordMe = await meOf(String(byPassword.headers['set-auth-token']));

    const byGoogle = await signInWithGoogle({ email: 'bia@example.com', name: 'Bia' });
    expect(byGoogle.statusCode).toBe(200);
    expect((await meOf(String(byGoogle.headers['set-auth-token']))).id).toBe(passwordMe.id);
    expect(await countUsers('bia@example.com')).toBe(1);
  });

  it('does not link when Google has not confirmed the e-mail', async () => {
    const ip = newIp();
    await post(
      '/v1/auth/sign-up/email',
      { email: 'carla@example.com', password: PASSWORD, name: 'Carla' },
      ip,
    );
    await post(
      '/v1/auth/email-otp/verify-email',
      { email: 'carla@example.com', otp: email.lastCode('carla@example.com') },
      ip,
    );
    const response = await signInWithGoogle({ email: 'carla@example.com', emailVerified: false });
    expect(response.statusCode).toBe(401);
    expect(response.headers['set-auth-token']).toBeUndefined();
  });

  it.each<[string, Partial<GoogleClaims>, string?]>([
    ['another nonce', { nonce: 'other-nonce' }],
    ['another app', { audience: 'other.apps.googleusercontent.com' }],
    ['another issuer', { issuer: 'https://evil.example.com' }],
    ['an old token', { issuedAt: Math.floor(Date.now() / 1000) - 2 * 3600 }],
  ])('refuses a token with %s', async (_case, claims) => {
    const response = await signInWithGoogle({ email: 'ana@example.com', ...claims });
    expect(response.statusCode).toBe(401);
    expect(response.headers['set-auth-token']).toBeUndefined();
  });

  it('refuses a token without a nonce or signed by another key', async () => {
    const withoutNonce = await google.idToken({ email: 'ana@example.com' });
    const noNonce = await post(
      '/v1/auth/sign-in/social',
      { provider: 'google', idToken: { token: withoutNonce } },
      newIp(),
    );
    expect(noNonce.statusCode).toBe(401);

    const forger = await FakeGoogle.create();
    const forged = await forger.idToken({ email: 'ana@example.com', nonce: 'n' });
    const response = await post(
      '/v1/auth/sign-in/social',
      { provider: 'google', idToken: { token: forged, nonce: 'n' } },
      newIp(),
    );
    expect(response.statusCode).toBe(401);
  });

  it('takes only ID tokens: no browser redirect, no callback', async () => {
    const redirect = await post('/v1/auth/sign-in/social', { provider: 'google' }, newIp());
    expect(redirect.statusCode).toBe(400);
    expect(redirect.json()).toMatchObject({ code: 'ID_TOKEN_REQUIRED' });

    const callback = await app.inject({
      method: 'GET',
      url: '/v1/auth/callback/google?code=x&state=y',
      remoteAddress: newIp(),
    });
    expect(callback.statusCode).toBe(404);
  });
});
