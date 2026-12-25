import {
  accountDeletionSchema,
  accountExportSchema,
  meSchema,
  problemDetailsSchema,
  type SyncPushChange,
} from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidV7Generator } from '../src/common/system-adapters';
import { createDatabase } from '../src/database/connection';
import {
  ACCOUNT_PURGE_CRON,
  ACCOUNT_PURGE_QUEUE,
  startAccountPurge,
} from '../src/modules/privacy/adapters/account-purge-job';
import { PurgeDueAccounts } from '../src/modules/privacy/application/purge-accounts';
import { acceptTerms, FakeEmail, MovingClock, startApp } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

// Data export and account deletion with a grace period (BACKEND.md §6, §14).

const PASSWORD = 'correct horse battery';
const T0 = '2026-12-01T10:00:00.000Z';

let database: TestDatabase;
let app: NestFastifyApplication;
const email = new FakeEmail();
const clock = new MovingClock();
let nextIp = 10;

beforeAll(async () => {
  database = await startDatabase();
  app = await startApp(database.url, email, undefined, clock);
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
});

const newId = () => uuidV7Generator.next();
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const codeOf = (body: string) => problemDetailsSchema.parse(JSON.parse(body)).code;

interface Account {
  address: string;
  token: string;
  deviceId: string;
  profileId: string;
}

async function signIn(address: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/v1/auth/sign-in/email',
    payload: { email: address, password: PASSWORD },
    remoteAddress: `10.6.0.${nextIp++}`,
  });
  const token = response.headers['set-auth-token'];
  if (typeof token !== 'string') throw new Error(`Sign-in failed: ${response.statusCode}`);
  return token;
}

const profile = (id: string, name: string): SyncPushChange => ({
  table: 'profiles',
  baseVersion: null,
  data: {
    id,
    name,
    birthDate: '1990-05-17',
    sex: 'female',
    heightCm: 165.5,
    unitSystem: 'metric',
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
});

const weight = (profileId: string): SyncPushChange => ({
  table: 'body_weights',
  baseVersion: null,
  data: {
    id: newId(),
    profileId,
    measuredOn: '2026-12-01',
    measuredAt: T0,
    weightKg: 70.5,
    notes: null,
    tagIds: [],
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
});

function push(account: Account, changes: SyncPushChange[]) {
  return app.inject({
    method: 'POST',
    url: '/v1/sync/push',
    payload: { profileId: account.profileId, deviceId: account.deviceId, changes },
    headers: { ...bearer(account.token), 'idempotency-key': newId() },
  });
}

function pull(account: Account) {
  return app.inject({
    method: 'GET',
    url: `/v1/sync/pull?profileId=${account.profileId}&cursor=0`,
    headers: bearer(account.token),
  });
}

/** A verified account with one connected profile that synced its name and a weight. */
async function createAccount(address: string, name: string): Promise<Account> {
  const ip = `10.6.0.${nextIp++}`;
  await app.inject({
    method: 'POST',
    url: '/v1/auth/sign-up/email',
    payload: { email: address, password: PASSWORD, name },
    remoteAddress: ip,
  });
  await app.inject({
    method: 'POST',
    url: '/v1/auth/email-otp/verify-email',
    payload: { email: address, otp: email.lastCode(address) },
    remoteAddress: ip,
  });
  const token = await signIn(address);
  await acceptTerms(app, token);
  const deviceId = newId();
  await app.inject({
    method: 'PUT',
    url: `/v1/devices/${deviceId}`,
    payload: { platform: 'desktop', name: 'Evully para Windows' },
    headers: bearer(token),
  });
  const me = meSchema.parse(
    (await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) })).json(),
  );
  const profileId = newId();
  await app.inject({
    method: 'PUT',
    url: `/v1/profiles/${profileId}/connection`,
    payload: { householdId: me.households[0]?.id },
    headers: bearer(token),
  });
  const account = { address, token, deviceId, profileId };
  const pushed = await push(account, [profile(profileId, name), weight(profileId)]);
  expect(pushed.statusCode, pushed.body).toBe(200);
  return account;
}

const me = (token: string) => app.inject({ method: 'GET', url: '/v1/me', headers: bearer(token) });

const sendCode = (token: string) =>
  app.inject({ method: 'POST', url: '/v1/account/deletion/code', headers: bearer(token) });

const confirm = (token: string, code: string) =>
  app.inject({
    method: 'POST',
    url: '/v1/account/deletion',
    payload: { code },
    headers: bearer(token),
  });

const cancel = (token: string) =>
  app.inject({ method: 'DELETE', url: '/v1/account/deletion', headers: bearer(token) });

/** Asks for the deletion and confirms it; returns the due date. */
async function requestDeletion(account: Account): Promise<string> {
  clock.advanceSeconds(61);
  expect((await sendCode(account.token)).statusCode).toBe(204);
  const response = await confirm(account.token, email.lastCode(account.address));
  expect(response.statusCode, response.body).toBe(200);
  return accountDeletionSchema.parse(response.json()).dueAt;
}

async function count(table: string, column: string, value: string): Promise<number> {
  const db = createDatabase(database.url);
  try {
    const { rows } = await sql<{
      n: number;
    }>`select count(*)::int as n from ${sql.table(table)} where ${sql.ref(column)} = ${value}`.execute(
      db,
    );
    return rows[0]?.n ?? 0;
  } finally {
    await db.destroy();
  }
}

let ana: Account;
let bia: Account;

beforeAll(async () => {
  ana = await createAccount('ana@example.com', 'Ana');
  bia = await createAccount('bia@example.com', 'Bia');
});

describe('account export', () => {
  it('has the account, its households and only its own profiles with every record', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/account/export',
      headers: bearer(ana.token),
    });
    expect(response.statusCode, response.body).toBe(200);
    const data = accountExportSchema.parse(response.json());
    expect(data.account).toMatchObject({
      email: 'ana@example.com',
      name: 'Ana',
      deletionDueAt: null,
    });
    expect(data.households).toEqual([expect.objectContaining({ name: 'Casa de Ana' })]);
    expect(data.consents.map((c) => c.document)).toEqual(['privacy', 'terms']);
    expect(data.profiles.map((p) => p.profileId)).toEqual([ana.profileId]);
    expect(data.profiles[0]?.records.map((r) => r.table).sort()).toEqual([
      'body_weights',
      'profiles',
    ]);
    expect(response.body).not.toContain(bia.profileId);
    expect(response.body).not.toContain('bia@example.com');
  });

  it('needs a session', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/account/export' });
    expect(response.statusCode).toBe(401);
  });
});

describe('deletion code', () => {
  let carla: Account;

  beforeAll(async () => {
    carla = await createAccount('carla@example.com', 'Carla');
  });

  it('is sent by e-mail at most once a minute', async () => {
    clock.advanceSeconds(61);
    expect((await sendCode(carla.token)).statusCode).toBe(204);
    expect(email.sent.at(-1)?.subject).toContain('Excluir sua conta');
    const again = await sendCode(carla.token);
    expect(again.statusCode).toBe(409);
    expect(codeOf(again.body)).toBe('account.deletion_code_wait');
  });

  it('refuses a wrong code, and the right one after 5 wrong tries', async () => {
    clock.advanceSeconds(61);
    await sendCode(carla.token);
    const code = email.lastCode(carla.address);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const response = await confirm(carla.token, wrong);
      expect(response.statusCode).toBe(422);
      expect(codeOf(response.body)).toBe('account.deletion_code_invalid');
    }
    expect(codeOf((await confirm(carla.token, code)).body)).toBe('account.deletion_code_invalid');
  });

  it('expires after 10 minutes', async () => {
    clock.advanceSeconds(61);
    await sendCode(carla.token);
    clock.advanceSeconds(10 * 60);
    const response = await confirm(carla.token, email.lastCode(carla.address));
    expect(codeOf(response.body)).toBe('account.deletion_code_invalid');
  });

  it('only works for the account it was sent to', async () => {
    clock.advanceSeconds(61);
    await sendCode(carla.token);
    const response = await confirm(bia.token, email.lastCode(carla.address));
    expect(codeOf(response.body)).toBe('account.deletion_code_invalid');
    expect((await me(carla.token)).statusCode).toBe(200);
  });

  it('rejects a malformed code', async () => {
    const response = await confirm(carla.token, '12ab');
    expect(response.statusCode).toBe(422);
    expect(codeOf(response.body)).toBe('request.invalid');
  });
});

describe('deletion with a grace period', () => {
  let dora: Account;

  beforeAll(async () => {
    dora = await createAccount('dora@example.com', 'Dora');
  });

  it('is due in 30 days, ends every session and sends an e-mail', async () => {
    const before = Date.parse(clock.nowIso());
    const other = await signIn(dora.address);
    const dueAt = await requestDeletion(dora);
    expect(Date.parse(dueAt) - before).toBeGreaterThanOrEqual(30 * 86_400_000);
    expect(Date.parse(dueAt) - before).toBeLessThan(30 * 86_400_000 + 120_000);
    expect((await me(dora.token)).statusCode).toBe(401);
    expect((await me(other)).statusCode).toBe(401);
    expect(email.sent.at(-1)?.subject).toBe('Sua conta do Evully será excluída');
  });

  it('shows the date after signing in again, and blocks sync until cancelled', async () => {
    dora.token = await signIn(dora.address);
    const body = meSchema.parse((await me(dora.token)).json());
    expect(body.deletionDueAt).not.toBeNull();
    for (const response of [await push(dora, [weight(dora.profileId)]), await pull(dora)]) {
      expect(response.statusCode).toBe(409);
      expect(codeOf(response.body)).toBe('account.deletion_pending');
    }
    const again = await sendCode(dora.token);
    expect(codeOf(again.body)).toBe('account.deletion_pending');
    const exported = await app.inject({
      method: 'GET',
      url: '/v1/account/export',
      headers: bearer(dora.token),
    });
    expect(exported.statusCode).toBe(200);
    expect(accountExportSchema.parse(exported.json()).account.deletionDueAt).toBe(
      body.deletionDueAt,
    );
  });

  it('is cancelled from the app; sync works again', async () => {
    expect((await cancel(dora.token)).statusCode).toBe(204);
    expect(email.sent.at(-1)?.subject).toContain('foi cancelada');
    expect(meSchema.parse((await me(dora.token)).json()).deletionDueAt).toBeNull();
    expect((await pull(dora)).statusCode).toBe(200);
    const twice = await cancel(dora.token);
    expect(twice.statusCode).toBe(404);
    expect(codeOf(twice.body)).toBe('account.deletion_not_found');
  });
});

describe('permanent deletion', () => {
  let eva: Account;
  let purge: PurgeDueAccounts;

  beforeAll(async () => {
    eva = await createAccount('eva@example.com', 'Eva');
    purge = app.get(PurgeDueAccounts);
  });

  it('waits for the grace period', async () => {
    await requestDeletion(ana);
    clock.advanceDays(29);
    expect(await purge.execute()).toBe(0);
    expect(await count('users', 'email', 'ana@example.com')).toBe(1);
  });

  it('then deletes the account and everything it owns, and nothing of others', async () => {
    const account = await count('users', 'email', 'ana@example.com');
    expect(account).toBe(1);
    clock.advanceDays(2);
    expect(await purge.execute()).toBe(1);
    expect(await count('users', 'email', 'ana@example.com')).toBe(0);
    for (const table of ['profiles', 'profile_details']) {
      expect(await count(table, 'id', ana.profileId)).toBe(0);
    }
    expect(await count('body_weights', 'profile_id', ana.profileId)).toBe(0);
    expect(await count('devices', 'id', ana.deviceId)).toBe(0);
    expect(await count('profile_details', 'id', bia.profileId)).toBe(1);
    expect(await count('body_weights', 'profile_id', bia.profileId)).toBe(1);
    const db = createDatabase(database.url);
    try {
      const { rows } = await sql<{
        n: number;
      }>`select count(*)::int as n from households where name = 'Casa de Ana'`.execute(db);
      expect(rows[0]?.n).toBe(0);
    } finally {
      await db.destroy();
    }
    const signIn = await app.inject({
      method: 'POST',
      url: '/v1/auth/sign-in/email',
      payload: { email: 'ana@example.com', password: PASSWORD },
      remoteAddress: `10.6.0.${nextIp++}`,
    });
    expect(signIn.statusCode).toBe(401);
  });

  it('runs as a daily pg-boss job', async () => {
    await requestDeletion(eva);
    clock.advanceDays(31);
    let boss: PgBoss | null = null;
    try {
      boss = await startAccountPurge(database.url, purge, 0.5);
      const schedules = await boss.getSchedules(ACCOUNT_PURGE_QUEUE);
      expect(schedules).toEqual([
        expect.objectContaining({ cron: ACCOUNT_PURGE_CRON, timezone: 'America/Sao_Paulo' }),
      ]);
      await boss.send(ACCOUNT_PURGE_QUEUE, {});
      await expect
        .poll(() => count('users', 'email', 'eva@example.com'), { timeout: 15_000 })
        .toBe(0);
    } finally {
      await boss?.stop({ graceful: false });
      const db = createDatabase(database.url);
      try {
        await sql`drop schema if exists pgboss cascade`.execute(db);
      } finally {
        await db.destroy();
      }
    }
  });
});
