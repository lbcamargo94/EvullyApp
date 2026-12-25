import { accountExportSchema, meSchema, problemDetailsSchema } from '@evully/contracts';
import { LEGAL_VERSION } from '@evully/domain';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidV7Generator } from '../src/common/system-adapters';
import { createDatabase } from '../src/database/connection';
import { FakeEmail, startApp } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

// Consent to the terms of use and privacy policy (BACKEND.md §14).

const PASSWORD = 'correct horse battery';

let database: TestDatabase;
let app: NestFastifyApplication;
const email = new FakeEmail();
let nextIp = 10;

beforeAll(async () => {
  database = await startDatabase();
  app = await startApp(database.url, email);
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const codeOf = (body: string) => problemDetailsSchema.parse(JSON.parse(body)).code;

async function signedIn(address: string, name: string): Promise<string> {
  const remoteAddress = `10.7.0.${nextIp++}`;
  await app.inject({
    method: 'POST',
    url: '/v1/auth/sign-up/email',
    payload: { email: address, password: PASSWORD, name },
    remoteAddress,
  });
  await app.inject({
    method: 'POST',
    url: '/v1/auth/email-otp/verify-email',
    payload: { email: address, otp: email.lastCode(address) },
    remoteAddress,
  });
  const response = await app.inject({
    method: 'POST',
    url: '/v1/auth/sign-in/email',
    payload: { email: address, password: PASSWORD },
    remoteAddress,
  });
  const token = response.headers['set-auth-token'];
  if (typeof token !== 'string') throw new Error('No set-auth-token header');
  return token;
}

const me = async (token: string) =>
  meSchema.parse(
    (await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) })).json(),
  );

const accept = (token: string, version: string) =>
  app.inject({
    method: 'POST',
    url: '/v1/account/consents',
    payload: { version },
    headers: bearer(token),
  });

async function connectProfile(token: string): Promise<string> {
  const profileId = uuidV7Generator.next();
  const householdId = (await me(token)).households[0]?.id;
  const response = await app.inject({
    method: 'PUT',
    url: `/v1/profiles/${profileId}/connection`,
    payload: { householdId },
    headers: bearer(token),
  });
  expect(response.statusCode).toBe(200);
  return profileId;
}

const pull = (token: string, profileId: string) =>
  app.inject({
    method: 'GET',
    url: `/v1/sync/pull?profileId=${profileId}&cursor=0`,
    headers: bearer(token),
  });

describe('consent', () => {
  let fabi: string;
  let gil: string;

  beforeAll(async () => {
    fabi = await signedIn('fabi@example.com', 'Fabi');
    gil = await signedIn('gil@example.com', 'Gil');
  });

  it('is pending on a new account, and the sync waits for it', async () => {
    expect((await me(fabi)).consentPending).toBe(true);
    const profileId = await connectProfile(fabi);
    const response = await pull(fabi, profileId);
    expect(response.statusCode).toBe(409);
    expect(codeOf(response.body)).toBe('account.consent_pending');
  });

  it('refuses a version that is not in force', async () => {
    const response = await accept(fabi, '2000-01-01');
    expect(response.statusCode).toBe(422);
    expect(codeOf(response.body)).toBe('account.consent_outdated');
    expect((await accept(fabi, 'ontem')).statusCode).toBe(422);
  });

  it('records the terms and the privacy policy, once per version', async () => {
    expect((await accept(fabi, LEGAL_VERSION)).statusCode).toBe(204);
    expect((await accept(fabi, LEGAL_VERSION)).statusCode).toBe(204);
    expect((await me(fabi)).consentPending).toBe(false);
    const db = createDatabase(database.url);
    try {
      const rows = await db
        .selectFrom('consent_records')
        .innerJoin('users', 'users.id', 'consent_records.user_id')
        .select(['users.email', 'consent_records.document', 'consent_records.version'])
        .orderBy('consent_records.document')
        .execute();
      expect(rows).toEqual([
        { email: 'fabi@example.com', document: 'privacy', version: LEGAL_VERSION },
        { email: 'fabi@example.com', document: 'terms', version: LEGAL_VERSION },
      ]);
    } finally {
      await db.destroy();
    }
  });

  it('lets the sync run once accepted', async () => {
    const profileId = await connectProfile(fabi);
    expect((await pull(fabi, profileId)).statusCode).toBe(200);
  });

  it("is per account: another account's acceptance does not count", async () => {
    expect((await me(gil)).consentPending).toBe(true);
    const exported = await app.inject({
      method: 'GET',
      url: '/v1/account/export',
      headers: bearer(gil),
    });
    expect(accountExportSchema.parse(exported.json()).consents).toEqual([]);
  });

  it('needs a session', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/account/consents',
      payload: { version: LEGAL_VERSION },
    });
    expect(response.statusCode).toBe(401);
  });
});
