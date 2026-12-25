import { meSchema, problemDetailsSchema } from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemClock, uuidV7Generator } from '../src/common/system-adapters';
import { createDatabase } from '../src/database/connection';
import { KyselyHouseholdRepository } from '../src/modules/accounts/adapters/kysely-household-repository';
import { EnsureHousehold } from '../src/modules/accounts/application/ensure-household';
import { FakeEmail, startApp } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

const PASSWORD = 'correct horse battery';

let database: TestDatabase;
let app: NestFastifyApplication;
const email = new FakeEmail();
// Each account comes from its own address, so the per-IP limits stay apart.
let nextIp = 10;

beforeAll(async () => {
  database = await startDatabase();
  app = await startApp(database.url, email);
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
});

function post(url: string, body: object, headers: Record<string, string> = {}, ip = '10.0.0.1') {
  return app.inject({ method: 'POST', url, payload: body, headers, remoteAddress: ip });
}

function cookieOf(response: { cookies: { name: string; value: string }[] }): string {
  return response.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

async function createAccount(
  address: string,
  name: string,
): Promise<{ cookie: string; ip: string }> {
  const ip = `10.0.1.${nextIp++}`;
  const signUp = await post(
    '/v1/auth/sign-up/email',
    { email: address, password: PASSWORD, name },
    {},
    ip,
  );
  expect(signUp.statusCode).toBe(200);
  const verify = await post(
    '/v1/auth/email-otp/verify-email',
    { email: address, otp: email.lastCode(address) },
    {},
    ip,
  );
  expect(verify.statusCode).toBe(200);
  const signIn = await post(
    '/v1/auth/sign-in/email',
    { email: address, password: PASSWORD },
    {},
    ip,
  );
  expect(signIn.statusCode).toBe(200);
  return { cookie: cookieOf(signIn), ip };
}

function me(cookie?: string) {
  return app.inject({ method: 'GET', url: '/v1/me', headers: cookie ? { cookie } : {} });
}

describe('accounts (BACKEND.md §4 and §6)', () => {
  it('signs up, confirms the e-mail with a code and creates the household', async () => {
    const ip = '10.0.2.1';
    const signUp = await post(
      '/v1/auth/sign-up/email',
      { email: 'Ana@Example.com', password: PASSWORD, name: 'Ana Souza' },
      {},
      ip,
    );
    expect(signUp.statusCode).toBe(200);
    expect(email.sent.at(-1)?.subject).toMatch(/^Seu código do Evully: \d{6}$/);

    const early = await post(
      '/v1/auth/sign-in/email',
      { email: 'ana@example.com', password: PASSWORD },
      {},
      ip,
    );
    expect(early.statusCode).toBe(403);

    const wrong = await post(
      '/v1/auth/email-otp/verify-email',
      { email: 'ana@example.com', otp: '000000' },
      {},
      ip,
    );
    expect(wrong.statusCode).toBe(400);
    const verify = await post(
      '/v1/auth/email-otp/verify-email',
      { email: 'ana@example.com', otp: email.lastCode('ana@example.com') },
      {},
      ip,
    );
    expect(verify.statusCode).toBe(200);

    const signIn = await post(
      '/v1/auth/sign-in/email',
      { email: 'ana@example.com', password: PASSWORD },
      {},
      ip,
    );
    expect(signIn.statusCode).toBe(200);
    const response = await me(cookieOf(signIn));
    expect(response.statusCode).toBe(200);
    const body = meSchema.parse(response.json());
    expect(body).toMatchObject({
      name: 'Ana Souza',
      email: 'ana@example.com',
      emailVerified: true,
    });
    expect(body.households).toEqual([
      { id: expect.any(String), name: 'Casa de Ana', role: 'owner' },
    ]);
  });

  it('refuses /v1/me without a session, as ProblemDetails', async () => {
    const response = await me();
    expect(response.statusCode).toBe(401);
    expect(problemDetailsSchema.parse(response.json()).code).toBe('http.401');
    expect((await me('better-auth.session_token=forged')).statusCode).toBe(401);
  });

  it('lets only invited e-mails sign up', async () => {
    const response = await post(
      '/v1/auth/sign-up/email',
      { email: 'stranger@example.com', password: PASSWORD, name: 'Stranger' },
      {},
      '10.0.2.2',
    );
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: 'SIGNUP_NOT_ALLOWED' });
    const db = createDatabase(database.url);
    try {
      const users = await sql<{
        n: number;
      }>`select count(*)::int as n from users where email = 'stranger@example.com'`.execute(db);
      expect(users.rows[0]?.n).toBe(0);
    } finally {
      await db.destroy();
    }
  });

  it('asks for at least 10 characters', async () => {
    const response = await post(
      '/v1/auth/sign-up/email',
      { email: 'carla@example.com', password: '123456789', name: 'Carla' },
      {},
      '10.0.2.3',
    );
    expect(response.statusCode).toBe(400);
  });

  it('answers a repeated sign-up like a new one, without revealing the account', async () => {
    await createAccount('bia@example.com', 'Bia');
    const sentBefore = email.sent.length;
    const again = await post(
      '/v1/auth/sign-up/email',
      { email: 'bia@example.com', password: 'another password', name: 'Someone' },
      {},
      '10.0.2.4',
    );
    expect(again.statusCode).toBe(200);
    expect(Object.keys(again.json() as object).sort()).toEqual(['token', 'user']);
    expect(email.sent.length).toBe(sentBefore);
  });

  it('shows each account only its own household', async () => {
    const ana = await post(
      '/v1/auth/sign-in/email',
      { email: 'ana@example.com', password: PASSWORD },
      {},
      '10.0.2.5',
    );
    const bia = await post(
      '/v1/auth/sign-in/email',
      { email: 'bia@example.com', password: PASSWORD },
      {},
      '10.0.2.6',
    );
    const anaMe = meSchema.parse((await me(cookieOf(ana))).json());
    const biaMe = meSchema.parse((await me(cookieOf(bia))).json());
    expect(anaMe.households).toHaveLength(1);
    expect(biaMe.households).toHaveLength(1);
    expect(anaMe.households[0]?.id).not.toBe(biaMe.households[0]?.id);
    expect(biaMe.households[0]?.name).toBe('Casa de Bia');
    expect(anaMe.id).not.toBe(biaMe.id);
  });

  it('creates the first household only once, even when called at the same time', async () => {
    const db = createDatabase(database.url);
    try {
      const user = await db
        .selectFrom('users')
        .select(['id', 'name'])
        .where('email', '=', 'ana@example.com')
        .executeTakeFirstOrThrow();
      const ensure = new EnsureHousehold(
        new KyselyHouseholdRepository(db),
        systemClock,
        uuidV7Generator,
      );
      await Promise.all([ensure.execute(user), ensure.execute(user), ensure.execute(user)]);
      const count = await sql<{
        n: number;
      }>`select count(*)::int as n from household_members where user_id = ${user.id}`.execute(db);
      expect(count.rows[0]?.n).toBe(1);
    } finally {
      await db.destroy();
    }
  });
});

describe('sessions and password (BACKEND.md §6)', () => {
  it('lists the sessions, ends one and signs out', async () => {
    const { cookie, ip } = await createAccount('carla@example.com', 'Carla Lima');
    const second = await post(
      '/v1/auth/sign-in/email',
      { email: 'carla@example.com', password: PASSWORD },
      {},
      ip,
    );
    const secondCookie = cookieOf(second);

    const list = await app.inject({
      method: 'GET',
      url: '/v1/auth/list-sessions',
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    const sessions = list.json() as { token: string }[];
    expect(sessions).toHaveLength(2);

    const secondToken = (second.json() as { token: string }).token;
    const revoke = await post('/v1/auth/revoke-session', { token: secondToken }, { cookie }, ip);
    expect(revoke.statusCode).toBe(200);
    expect((await me(secondCookie)).statusCode).toBe(401);
    expect((await me(cookie)).statusCode).toBe(200);

    const signOut = await post('/v1/auth/sign-out', {}, { cookie }, ip);
    expect(signOut.statusCode).toBe(200);
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it('resets the password with an e-mailed code and ends the old sessions', async () => {
    const ip = '10.0.3.1';
    const before = await post(
      '/v1/auth/sign-in/email',
      { email: 'bia@example.com', password: PASSWORD },
      {},
      ip,
    );
    const oldCookie = cookieOf(before);

    const request = await post(
      '/v1/auth/email-otp/request-password-reset',
      { email: 'bia@example.com' },
      {},
      ip,
    );
    expect(request.statusCode).toBe(200);
    expect(email.sent.at(-1)?.subject).toMatch(/^Redefinir sua senha do Evully: \d{6}$/);

    const reset = await post(
      '/v1/auth/email-otp/reset-password',
      {
        email: 'bia@example.com',
        otp: email.lastCode('bia@example.com'),
        password: 'a brand new password',
      },
      {},
      ip,
    );
    expect(reset.statusCode).toBe(200);
    expect((await me(oldCookie)).statusCode).toBe(401);

    const oldPassword = await post(
      '/v1/auth/sign-in/email',
      { email: 'bia@example.com', password: PASSWORD },
      {},
      ip,
    );
    expect(oldPassword.statusCode).toBe(401);
    const newPassword = await post(
      '/v1/auth/sign-in/email',
      { email: 'bia@example.com', password: 'a brand new password' },
      {},
      ip,
    );
    expect(newPassword.statusCode).toBe(200);
  });

  it('answers a reset request for an unknown e-mail like a known one', async () => {
    const sentBefore = email.sent.length;
    const response = await post(
      '/v1/auth/email-otp/request-password-reset',
      { email: 'nobody@example.com' },
      {},
      '10.0.3.2',
    );
    expect(response.statusCode).toBe(200);
    expect(email.sent.length).toBe(sentBefore);
  });

  it('limits sign-in attempts per address', async () => {
    const ip = '10.0.4.1';
    const attempts = [];
    for (let i = 0; i < 6; i++) {
      attempts.push(
        (
          await post(
            '/v1/auth/sign-in/email',
            // An address no other test uses: this one counts per IP, not per account.
            { email: 'per-ip@example.com', password: `wrong password ${i}` },
            {},
            ip,
          )
        ).statusCode,
      );
    }
    expect(attempts.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(attempts[5]).toBe(429);
  });

  it('keeps passwordless sign-in and link-based flows switched off', async () => {
    const otp = await post(
      '/v1/auth/sign-in/email-otp',
      { email: 'ana@example.com', otp: '123456' },
      {},
      '10.0.5.1',
    );
    expect(otp.statusCode).toBe(404);
    const link = await post(
      '/v1/auth/request-password-reset',
      { email: 'ana@example.com' },
      {},
      '10.0.5.2',
    );
    expect(link.statusCode).toBe(404);
  });
});
