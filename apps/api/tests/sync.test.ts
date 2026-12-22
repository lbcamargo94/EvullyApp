import {
  accountProfileSchema,
  meSchema,
  problemDetailsSchema,
  syncPullResultSchema,
  syncPushResultSchema,
  type SyncPushChange,
  type SyncPushInput,
} from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidV7Generator } from '../src/common/system-adapters';
import { createDatabase } from '../src/database/connection';
import { FakeEmail, startApp } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

// Several devices on one account (BACKEND.md §7.3–§7.5).

const PASSWORD = 'correct horse battery';
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-02T10:00:00.000Z';
const T2 = '2026-12-03T10:00:00.000Z';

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

const newId = () => uuidV7Generator.next();
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

interface Device {
  token: string;
  deviceId: string;
}

interface Account {
  profileId: string;
  a: Device;
  b: Device;
}

async function signIn(address: string): Promise<string> {
  const ip = `10.2.0.${nextIp++}`;
  const response = await app.inject({
    method: 'POST',
    url: '/v1/auth/sign-in/email',
    payload: { email: address, password: PASSWORD },
    remoteAddress: ip,
  });
  const token = response.headers['set-auth-token'];
  if (typeof token !== 'string') throw new Error('No set-auth-token header');
  return token;
}

async function device(token: string): Promise<Device> {
  const deviceId = newId();
  const response = await app.inject({
    method: 'PUT',
    url: `/v1/devices/${deviceId}`,
    payload: { platform: 'desktop', name: 'Evully para Windows' },
    headers: bearer(token),
  });
  expect(response.statusCode).toBe(200);
  return { token, deviceId };
}

/** An account with one connected profile and two devices, each with its own session. */
async function createAccount(address: string, name: string): Promise<Account> {
  const ip = `10.2.0.${nextIp++}`;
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
  const a = await device(await signIn(address));
  const b = await device(await signIn(address));
  const me = await app.inject({ method: 'GET', url: '/v1/me', headers: bearer(a.token) });
  const householdId = meSchema.parse(me.json()).households[0]?.id;
  const profileId = newId();
  const connect = await app.inject({
    method: 'PUT',
    url: `/v1/profiles/${profileId}/connection`,
    payload: { householdId },
    headers: bearer(a.token),
  });
  expect(connect.statusCode).toBe(200);
  return { profileId, a, b };
}

function push(from: Device, input: Omit<SyncPushInput, 'deviceId'>, key = newId()) {
  return app.inject({
    method: 'POST',
    url: '/v1/sync/push',
    payload: { ...input, deviceId: from.deviceId },
    headers: { ...bearer(from.token), 'idempotency-key': key },
  });
}

async function pushOk(from: Device, profileId: string, changes: SyncPushChange[], key?: string) {
  const response = await push(from, { profileId, changes }, key);
  expect(response.statusCode, response.body).toBe(200);
  return syncPushResultSchema.parse(response.json());
}

async function pull(from: Device, profileId: string, cursor = 0, limit?: number) {
  const query = `profileId=${profileId}&cursor=${cursor}${limit ? `&limit=${limit}` : ''}`;
  const response = await app.inject({
    method: 'GET',
    url: `/v1/sync/pull?${query}`,
    headers: bearer(from.token),
  });
  expect(response.statusCode, response.body).toBe(200);
  return syncPullResultSchema.parse(response.json());
}

function codeOf(body: string): string | undefined {
  return problemDetailsSchema.parse(JSON.parse(body)).code;
}

const profile = (id: string, name = 'Ana', updatedAt = T0): SyncPushChange => ({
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
    updatedAt,
    deletedAt: null,
  },
});

const tag = (profileId: string, id = newId()): SyncPushChange => ({
  table: 'tags',
  baseVersion: null,
  data: {
    id,
    profileId,
    name: 'Jejum',
    sortOrder: 1,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
});

function weight(
  profileId: string,
  id: string,
  options: { kg?: number; base?: number | null; tagIds?: string[]; deletedAt?: string } = {},
): SyncPushChange {
  return {
    table: 'body_weights',
    baseVersion: options.base ?? null,
    data: {
      id,
      profileId,
      measuredOn: '2026-12-01',
      measuredAt: T0,
      weightKg: options.kg ?? 72.35,
      notes: null,
      createdAt: T0,
      updatedAt: options.deletedAt ?? T1,
      deletedAt: options.deletedAt ?? null,
      tagIds: options.tagIds ?? [],
    },
  };
}

function bodyChanges(profileId: string): SyncPushChange[] {
  const questionnaireId = newId();
  const tagId = newId();
  return [
    profile(profileId),
    {
      table: 'projects',
      baseVersion: null,
      data: {
        id: newId(),
        profileId,
        name: 'Verão',
        objective: 'fat_loss',
        startDate: '2026-12-01',
        targetDate: '2027-03-01',
        status: 'active',
        notes: null,
        weeklyRateMinKg: 0.25,
        weeklyRateMaxKg: 0.5,
        createdAt: T0,
        updatedAt: T0,
        deletedAt: null,
      },
    },
    {
      table: 'profile_questionnaires',
      baseVersion: null,
      data: {
        id: questionnaireId,
        profileId,
        questionnaireCode: 'onboarding',
        questionnaireVersion: '1',
        answers: '{"goal":"fat_loss"}',
        status: 'completed',
        completedAt: T0,
        createdAt: T0,
        updatedAt: T0,
      },
    },
    {
      table: 'tracking_configs',
      baseVersion: null,
      data: {
        id: newId(),
        profileId,
        effectiveFrom: '2026-12-01',
        weightDisplay: 'trend',
        focusAreas: '["waist"]',
        enabledModules: '["weights"]',
        source: 'questionnaire',
        ruleVersion: '1',
        questionnaireId,
        createdAt: T0,
        updatedAt: T0,
      },
    },
    {
      table: 'profile_measurement_types',
      baseVersion: null,
      data: {
        id: newId(),
        profileId,
        measurementTypeId: '01920000-0000-7000-8000-000000000001',
        sortOrder: 1,
        isActive: 1,
        createdAt: T0,
        updatedAt: T0,
      },
    },
    tag(profileId, tagId),
    weight(profileId, newId(), { tagIds: [tagId] }),
    {
      table: 'body_measurements',
      baseVersion: null,
      data: {
        id: newId(),
        profileId,
        measuredOn: '2026-12-01',
        measuredAt: T0,
        notes: 'Manhã',
        createdAt: T0,
        updatedAt: T0,
        deletedAt: null,
        values: [
          {
            id: newId(),
            measurementTypeId: '01920000-0000-7000-8000-000000000001',
            valueCm: 81.5,
            createdAt: T0,
            updatedAt: T0,
          },
        ],
      },
    },
  ];
}

describe('sync between devices (BACKEND.md §7.3)', () => {
  let ana: Account;
  let bia: Account;

  beforeAll(async () => {
    ana = await createAccount('ana@example.com', 'Ana');
    bia = await createAccount('bia@example.com', 'Bia');
  });

  it('sends every body record to the other device exactly as it was', async () => {
    const changes = bodyChanges(ana.profileId);
    const pushed = await pushOk(ana.a, ana.profileId, changes);
    expect(pushed.conflicts).toBe(0);
    expect(pushed.results.map((r) => r.status)).toEqual(changes.map(() => 'applied'));
    const versions = pushed.results.map((r) => r.serverVersion);
    expect([...versions].sort((x, y) => x - y)).toEqual(versions);

    const pulled = await pull(ana.b, ana.profileId);
    expect(pulled.hasMore).toBe(false);
    expect(pulled.nextCursor).toBe(versions.at(-1));
    const byId = new Map(pulled.changes.map((c) => [c.data.id, c]));
    for (const change of changes) {
      expect(byId.get(change.data.id)?.data).toEqual(change.data);
    }
  });

  it('shows the profile name in the account list once it synced', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/profiles',
      headers: bearer(ana.b.token),
    });
    const [listed] = accountProfileSchema.array().parse(response.json());
    expect(listed).toMatchObject({ profileId: ana.profileId, name: 'Ana' });
  });

  it('answers a repeated push with the first answer, writing nothing again', async () => {
    const key = newId();
    const id = newId();
    const first = await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id)], key);
    const again = await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id)], key);
    expect(again).toEqual(first);
    const after = await pull(ana.b, ana.profileId, (first.results[0]?.serverVersion ?? 0) - 1);
    expect(after.changes.map((c) => c.serverVersion)).toEqual([first.results[0]?.serverVersion]);
  });

  it('lets the last edit win and records the conflict', async () => {
    const id = newId();
    const created = await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id)]);
    const base = created.results[0]?.serverVersion ?? 0;
    await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id, { kg: 71, base })]);
    const late = await pushOk(ana.b, ana.profileId, [weight(ana.profileId, id, { kg: 70, base })]);
    expect(late.conflicts).toBe(1);
    expect(late.results[0]?.status).toBe('applied');

    const pulled = await pull(ana.a, ana.profileId, base);
    const last = pulled.changes.filter((c) => c.data.id === id).at(-1);
    expect(last?.table === 'body_weights' && last.data.weightKg).toBe(70);
    const conflicts = await countConflicts(id);
    expect(conflicts).toEqual([{ kind: 'edit', discarded_kg: 71 }]);
  });

  it('keeps a deletion over an edit made from an older version', async () => {
    const id = newId();
    const created = await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id)]);
    const base = created.results[0]?.serverVersion ?? 0;
    const deleted = await pushOk(ana.a, ana.profileId, [
      weight(ana.profileId, id, { base, deletedAt: T2 }),
    ]);
    const edit = await pushOk(ana.b, ana.profileId, [weight(ana.profileId, id, { kg: 69, base })]);
    const [result] = edit.results;
    expect(result?.status).toBe('rejected');
    expect(result?.serverVersion).toBe(deleted.results[0]?.serverVersion);
    expect(result?.current?.data).toMatchObject({ id, deletedAt: T2, weightKg: 72.35 });
    expect(edit.conflicts).toBe(1);
  });

  it('lets a deletion win over an edit made on another device', async () => {
    const id = newId();
    const created = await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id)]);
    const base = created.results[0]?.serverVersion ?? 0;
    await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id, { kg: 75, base })]);
    const deletion = await pushOk(ana.b, ana.profileId, [
      weight(ana.profileId, id, { base, deletedAt: T2 }),
    ]);
    expect(deletion.results[0]?.status).toBe('applied');
    expect(deletion.conflicts).toBe(1);
    expect(await countConflicts(id)).toEqual([{ kind: 'delete', discarded_kg: 75 }]);
  });

  it('pages the pull with a cursor', async () => {
    const own = await createAccount('carla@example.com', 'Carla');
    await pushOk(own.a, own.profileId, [
      profile(own.profileId, 'Carla'),
      tag(own.profileId),
      tag(own.profileId),
    ]);
    const first = await pull(own.b, own.profileId, 0, 2);
    expect(first.changes).toHaveLength(2);
    expect(first.hasMore).toBe(true);
    const second = await pull(own.b, own.profileId, first.nextCursor, 2);
    expect(second.changes).toHaveLength(1);
    expect(second.hasMore).toBe(false);
    const empty = await pull(own.b, own.profileId, second.nextCursor);
    expect(empty).toEqual({ changes: [], nextCursor: second.nextCursor, hasMore: false });
  });

  it('rolls back an interrupted batch as a whole', async () => {
    const id = newId();
    const before = await pull(ana.b, ana.profileId);
    const response = await push(ana.a, {
      profileId: ana.profileId,
      changes: [weight(ana.profileId, id), weight(ana.profileId, newId(), { tagIds: [newId()] })],
    });
    expect(response.statusCode).toBe(422);
    expect(codeOf(response.body)).toBe('sync.invalid_reference');
    const after = await pull(ana.b, ana.profileId, before.nextCursor);
    expect(after.changes).toEqual([]);
    // Sent again without the bad record, it goes through.
    await pushOk(ana.a, ana.profileId, [weight(ana.profileId, id)]);
  });

  describe('isolation (BACKEND.md §4.2)', () => {
    it("never reads or writes another account's profile", async () => {
      const read = await app.inject({
        method: 'GET',
        url: `/v1/sync/pull?profileId=${ana.profileId}`,
        headers: bearer(bia.a.token),
      });
      expect(read.statusCode).toBe(404);
      const write = await push(bia.a, {
        profileId: ana.profileId,
        changes: [tag(ana.profileId)],
      });
      expect(write.statusCode).toBe(404);
    });

    it("refuses a record id of another profile and another profile's tag", async () => {
      const [anaTag] = (await pull(ana.a, ana.profileId)).changes.filter((c) => c.table === 'tags');
      const taken = await push(bia.a, {
        profileId: bia.profileId,
        changes: [tag(bia.profileId, anaTag?.data.id)],
      });
      expect(taken.statusCode).toBe(409);
      expect(codeOf(taken.body)).toBe('sync.record_taken');

      const foreignTag = await push(bia.a, {
        profileId: bia.profileId,
        changes: [weight(bia.profileId, newId(), { tagIds: [anaTag?.data.id ?? ''] })],
      });
      expect(foreignTag.statusCode).toBe(422);
      expect(codeOf(foreignTag.body)).toBe('sync.invalid_reference');
    });

    it("refuses another account's device and a change of another profile", async () => {
      const foreignDevice = await app.inject({
        method: 'POST',
        url: '/v1/sync/push',
        payload: {
          profileId: bia.profileId,
          deviceId: ana.a.deviceId,
          changes: [tag(bia.profileId)],
        },
        headers: { ...bearer(bia.a.token), 'idempotency-key': newId() },
      });
      expect(foreignDevice.statusCode).toBe(404);
      expect(codeOf(foreignDevice.body)).toBe('device.not_found');

      const mixed = await push(bia.a, { profileId: bia.profileId, changes: [tag(ana.profileId)] });
      expect(mixed.statusCode).toBe(422);
      expect(codeOf(mixed.body)).toBe('sync.wrong_profile');
    });
  });

  it('validates the request and requires a session', async () => {
    const noKey = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      payload: {
        profileId: ana.profileId,
        deviceId: ana.a.deviceId,
        changes: [tag(ana.profileId)],
      },
      headers: bearer(ana.a.token),
    });
    expect(noKey.statusCode).toBe(422);
    const badRecord = await push(ana.a, {
      profileId: ana.profileId,
      changes: [{ ...weight(ana.profileId, newId()), data: { id: newId() } } as SyncPushChange],
    });
    expect(badRecord.statusCode).toBe(422);
    const anonymous = await app.inject({
      method: 'GET',
      url: `/v1/sync/pull?profileId=${ana.profileId}`,
    });
    expect(anonymous.statusCode).toBe(401);
  });
});

async function countConflicts(recordId: string) {
  const db = createDatabase(database.url);
  try {
    const { rows } = await sql<{ kind: string; discarded_kg: number }>`
      select kind, (discarded->>'weightKg')::float as discarded_kg
      from sync_conflicts where record_id = ${recordId} order by created_at`.execute(db);
    return rows;
  } finally {
    await db.destroy();
  }
}
