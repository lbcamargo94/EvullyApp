import {
  accountProfileSchema,
  deviceSchema,
  meSchema,
  problemDetailsSchema,
  profileConnectionSchema,
} from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidV7Generator } from '../src/common/system-adapters';
import { FakeEmail, startApp } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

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

interface Account {
  token: string;
  householdId: string;
}

function post(url: string, body: object, ip: string, headers: Record<string, string> = {}) {
  return app.inject({ method: 'POST', url, payload: body, headers, remoteAddress: ip });
}

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

/** Signs up, confirms and signs in like the desktop: the token comes in `set-auth-token`. */
async function createAccount(address: string, name: string): Promise<Account> {
  const ip = `10.1.0.${nextIp++}`;
  await post('/v1/auth/sign-up/email', { email: address, password: PASSWORD, name }, ip);
  await post(
    '/v1/auth/email-otp/verify-email',
    { email: address, otp: email.lastCode(address) },
    ip,
  );
  const signIn = await post('/v1/auth/sign-in/email', { email: address, password: PASSWORD }, ip);
  expect(signIn.statusCode).toBe(200);
  const token = signIn.headers['set-auth-token'];
  if (typeof token !== 'string') throw new Error('No set-auth-token header');
  const me = await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) });
  const householdId = meSchema.parse(me.json()).households[0]?.id;
  if (!householdId) throw new Error('No household');
  return { token, householdId };
}

function put(url: string, body: object, token?: string) {
  return app.inject({
    method: 'PUT',
    url,
    payload: body,
    headers: token ? bearer(token) : {},
  });
}

let ana: Account;
let bia: Account;

beforeAll(async () => {
  ana = await createAccount('ana@example.com', 'Ana Souza');
  bia = await createAccount('bia@example.com', 'Bia Lima');
});

describe('bearer sessions (BACKEND.md §6)', () => {
  it('accepts the signed token and refuses the raw one', async () => {
    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(ana.token) });
    expect(me.statusCode).toBe(200);
    const raw = ana.token.split('.')[0] ?? '';
    const refused = await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(raw) });
    expect(refused.statusCode).toBe(401);
  });

  it('signs out with the token', async () => {
    const extra = await post(
      '/v1/auth/sign-in/email',
      { email: 'ana@example.com', password: PASSWORD },
      '10.1.1.1',
    );
    const token = String(extra.headers['set-auth-token']);
    const signOut = await post('/v1/auth/sign-out', {}, '10.1.1.1', bearer(token));
    expect(signOut.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) });
    expect(after.statusCode).toBe(401);
  });
});

describe('devices (BACKEND.md §4.1)', () => {
  it('registers a device and refreshes it on the next call', async () => {
    const id = uuidV7Generator.next();
    const first = await put(
      `/v1/devices/${id}`,
      { platform: 'desktop', name: 'Evully para Windows' },
      ana.token,
    );
    expect(first.statusCode).toBe(200);
    expect(deviceSchema.parse(first.json())).toMatchObject({ id, platform: 'desktop' });
    const again = await put(`/v1/devices/${id}`, { platform: 'desktop', name: 'Outro' }, ana.token);
    expect(again.statusCode).toBe(200);
    expect(deviceSchema.parse(again.json()).name).toBe('Outro');
  });

  it("refuses another account's device id", async () => {
    const id = uuidV7Generator.next();
    await put(`/v1/devices/${id}`, { platform: 'desktop', name: 'PC' }, ana.token);
    const taken = await put(`/v1/devices/${id}`, { platform: 'desktop', name: 'PC' }, bia.token);
    expect(taken.statusCode).toBe(409);
    expect(problemDetailsSchema.parse(taken.json()).code).toBe('device.taken');
  });

  it('validates the input', async () => {
    const badId = await put(
      '/v1/devices/not-a-uuid',
      { platform: 'desktop', name: 'PC' },
      ana.token,
    );
    expect(badId.statusCode).toBe(422);
    const badBody = await put(
      `/v1/devices/${uuidV7Generator.next()}`,
      { platform: 'toaster', name: 'PC' },
      ana.token,
    );
    expect(problemDetailsSchema.parse(badBody.json()).code).toBe('request.invalid');
  });

  it('requires a session', async () => {
    const response = await put(`/v1/devices/${uuidV7Generator.next()}`, {
      platform: 'desktop',
      name: 'PC',
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('profile connection (BACKEND.md §7.2)', () => {
  it('connects a profile with its own id, idempotently', async () => {
    const id = uuidV7Generator.next();
    const url = `/v1/profiles/${id}/connection`;
    const first = await put(url, { householdId: ana.householdId }, ana.token);
    expect(first.statusCode).toBe(200);
    const connection = profileConnectionSchema.parse(first.json());
    expect(connection).toMatchObject({ profileId: id, householdId: ana.householdId });
    const again = await put(url, { householdId: ana.householdId }, ana.token);
    expect(profileConnectionSchema.parse(again.json())).toEqual(connection);
  });

  it("refuses a profile of another account and another account's household", async () => {
    const id = uuidV7Generator.next();
    await put(`/v1/profiles/${id}/connection`, { householdId: ana.householdId }, ana.token);
    const taken = await put(
      `/v1/profiles/${id}/connection`,
      { householdId: bia.householdId },
      bia.token,
    );
    expect(taken.statusCode).toBe(409);
    expect(problemDetailsSchema.parse(taken.json()).code).toBe('profile.taken');

    const household = await put(
      `/v1/profiles/${uuidV7Generator.next()}/connection`,
      { householdId: ana.householdId },
      bia.token,
    );
    expect(household.statusCode).toBe(404);
    expect(problemDetailsSchema.parse(household.json()).code).toBe('household.not_found');
  });

  it('lists only the profiles of the signed-in account', async () => {
    const mine = uuidV7Generator.next();
    await put(`/v1/profiles/${mine}/connection`, { householdId: bia.householdId }, bia.token);
    const list = await app.inject({
      method: 'GET',
      url: '/v1/profiles',
      headers: bearer(bia.token),
    });
    expect(list.statusCode).toBe(200);
    const ids = accountProfileSchema
      .array()
      .parse(list.json())
      .map((p) => p.profileId);
    expect(ids).toEqual([mine]);
  });

  it('connects concurrently to one row', async () => {
    const id = uuidV7Generator.next();
    const url = `/v1/profiles/${id}/connection`;
    const results = await Promise.all(
      [1, 2, 3].map(() => put(url, { householdId: ana.householdId }, ana.token)),
    );
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200]);
  });
});
