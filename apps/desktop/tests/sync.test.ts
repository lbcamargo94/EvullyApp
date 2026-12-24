import { parseLocalDate, SYNC_TABLES_ROUTINE, ValidationError } from '@evully/domain';
import { sql } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';
import { seedClock, seedCoach, seedDemo, seedHealthFiles } from '../seed/demo-seed';
import type { Clock } from '../src/modules/shared/ports';
import type { SessionTokenStore } from '../src/modules/sync/ports/account-ports';
import {
  createTestApp,
  fixedClock,
  memoryAccount,
  memoryCoach,
  must,
  noDialogs,
  noExportFiles,
  noHealthFiles,
  noImportFiles,
  noTransferFiles,
  sequentialIds,
} from './helpers';

// Two computers and one account on the same in-memory server (BACKEND.md §7.5).

const PASSWORD = 'correct horse battery';
const EMAIL = 'ana@example.com';
const WAIST = '01920000-0000-7000-8000-000000000001';
const person = { birthDate: null, sex: null, heightCm: null } as const;

type Server = ReturnType<typeof memoryAccount>;
type Computer = Awaited<ReturnType<typeof computer>>;

const opened: { dispose: () => Promise<void> }[] = [];

afterEach(async () => {
  for (const app of opened.splice(0)) await app.dispose();
});

/** A computer with its own database and its own encrypted token store. */
async function computer(server: Server, device: number, clock: Clock = fixedClock()) {
  const saved = new Map<string, string>();
  const tokens: SessionTokenStore = {
    available: () => true,
    read: async (id) => saved.get(id) ?? null,
    save: async (id, token) => void saved.set(id, token),
    remove: async (id) => void saved.delete(id),
  };
  const app = await createTestApp(
    clock,
    noDialogs,
    noImportFiles,
    { restart: () => undefined },
    noExportFiles,
    noTransferFiles,
    device === 1 ? seedHealthFiles : noHealthFiles,
    device === 1 ? seedCoach : memoryCoach(),
    { available: true, api: server.api, google: server.google, tokens },
    sequentialIds(device),
  );
  const result = { ...app, saved };
  opened.push(result);
  return result;
}

async function connected(server: Server) {
  const a = await computer(server, 1);
  const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });
  await a.handlers['account:connect']({ profileId: lucas.id, email: EMAIL, password: PASSWORD });
  await a.sync.whenIdle();
  return { a, profileId: lucas.id };
}

async function download(server: Server, profileId: string) {
  const b = await computer(server, 2);
  await b.handlers['account:download']({ profileId, email: EMAIL, password: PASSWORD });
  return b;
}

const sync = (app: Computer, profileId: string) => app.handlers['account:sync']({ profileId });

function weigh(app: Computer, profileId: string, weightKg: number, tagIds: string[] = []) {
  return app.handlers['weights:register']({
    profileId,
    measuredOn: '2026-10-06',
    measuredAt: '2026-10-06T10:00:00.000Z',
    weightKg,
    tagIds,
    notes: null,
  });
}

function edit(app: Computer, profileId: string, id: string, weightKg: number) {
  return app.handlers['weights:update']({
    profileId,
    id,
    measuredOn: '2026-10-06',
    measuredAt: '2026-10-06T10:00:00.000Z',
    weightKg,
    tagIds: [],
    notes: null,
  });
}

async function states(app: Computer, table: 'body_weights' | 'profiles') {
  const { rows } = await sql<{ id: string; sync_state: string; server_version: number | null }>`
    select id, sync_state, server_version from ${sql.table(table)} order by id`.execute(app.db);
  return rows;
}

describe('first connection (BACKEND.md §7.2)', () => {
  it('sends the whole profile and leaves it synced', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });
    const other = await a.handlers['profiles:create']({ name: 'Bia', ...person });
    const tag = await a.handlers['tags:create']({ profileId: lucas.id, name: 'Jejum' });
    await weigh(a, lucas.id, 80.4, [tag.id]);
    await a.handlers['tracking:set-measurements']({
      profileId: lucas.id,
      measurementTypeIds: [WAIST],
    });
    await a.handlers['measurements:register']({
      profileId: lucas.id,
      measuredOn: '2026-10-06',
      measuredAt: '2026-10-06T10:00:00.000Z',
      values: [{ measurementTypeId: WAIST, valueCm: 90.5 }],
      notes: null,
    });
    await weigh(a, other.id, 60);

    await a.handlers['account:connect']({ profileId: lucas.id, email: EMAIL, password: PASSWORD });
    await a.sync.whenIdle();

    const sent = [...server.state.records.values()];
    expect(sent.every((record) => record.profileId === lucas.id)).toBe(true);
    const tables = [...new Set(sent.map((record) => record.change.table))];
    expect(tables).toEqual(
      expect.arrayContaining([
        'profiles',
        'tags',
        'body_weights',
        'body_measurements',
        'profile_measurement_types',
      ]),
    );
    const session = sent.find((record) => record.change.table === 'body_measurements')?.change;
    expect(session?.data).toMatchObject({ values: [{ measurementTypeId: WAIST, valueCm: 90.5 }] });
    const weight = sent.find((record) => record.change.table === 'body_weights')?.change;
    expect(weight?.data).toMatchObject({ weightKg: 80.4, tagIds: [tag.id] });

    const status = await a.handlers['account:status']({ profileId: lucas.id });
    expect(status.connection).toMatchObject({
      pendingChanges: 0,
      syncError: null,
      lastSyncedAt: '2026-10-07T10:00:00.000Z',
    });
    // The other profile is not connected: it stays pending and on this computer only.
    expect(
      (await states(a, 'body_weights')).filter((r) => r.sync_state === 'pending'),
    ).toHaveLength(1);
  });
});

describe('changes made by the app (migration 0033)', () => {
  it('marks a synced row pending on every edit, also through its tags and values', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const weight = await weigh(a, profileId, 80);
    await a.handlers['tracking:set-measurements']({ profileId, measurementTypeIds: [WAIST] });
    const session = await a.handlers['measurements:register']({
      profileId,
      measuredOn: '2026-10-06',
      measuredAt: '2026-10-06T10:00:00.000Z',
      values: [{ measurementTypeId: WAIST, valueCm: 90 }],
      notes: null,
    });
    await sync(a, profileId);
    expect((await states(a, 'body_weights')).map((r) => r.sync_state)).toEqual(['synced']);

    await edit(a, profileId, weight.id, 79.5);
    const [edited] = await states(a, 'body_weights');
    expect(edited?.sync_state).toBe('pending');
    expect(edited?.server_version).not.toBeNull();

    await sync(a, profileId);
    await sql`delete from body_measurement_values where measurement_id = ${session.id}`.execute(
      a.db,
    );
    const { rows } = await sql<{ sync_state: string }>`
      select sync_state from body_measurements where id = ${session.id}`.execute(a.db);
    expect(rows[0]?.sync_state).toBe('pending');
  });
});

describe('two computers (BACKEND.md §7.3)', () => {
  it('downloads a profile of the account with the same id and every record', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const tag = await a.handlers['tags:create']({ profileId, name: 'Jejum' });
    await weigh(a, profileId, 80.4, [tag.id]);
    await sync(a, profileId);

    const b = await computer(server, 2);
    const remote = await b.handlers['account:list-remote']({ email: EMAIL, password: PASSWORD });
    expect(remote).toEqual([{ profileId, name: 'Lucas' }]);
    await b.handlers['account:download']({ profileId, email: EMAIL, password: PASSWORD });

    const [weight] = await b.handlers['weights:list']({ profileId });
    expect(weight).toMatchObject({ weightKg: 80.4, tags: [{ id: tag.id, name: 'Jejum' }] });
    expect((await b.handlers['profiles:list'](undefined)).map((p) => p.name)).toEqual(['Lucas']);
    const status = await b.handlers['account:status']({ profileId });
    expect(status.connection).toMatchObject({ pendingChanges: 0, needsSignIn: false });
    // Nothing left to download on either computer.
    expect(await a.handlers['account:list-remote']({ email: EMAIL, password: PASSWORD })).toEqual(
      [],
    );
    await expect(
      b.handlers['account:download']({ profileId, email: EMAIL, password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'account.profile_exists' });
  });

  it('downloads across several pages', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    for (const kg of [80, 81, 82, 83, 84]) await weigh(a, profileId, kg);
    await sync(a, profileId);
    server.state.pageSize = 2;
    const b = await download(server, profileId);
    expect(await b.handlers['weights:list']({ profileId })).toHaveLength(5);
  });

  it('carries edits and deletions both ways', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const weight = await weigh(a, profileId, 80);
    await sync(a, profileId);
    const b = await download(server, profileId);

    await edit(a, profileId, weight.id, 78.2);
    await sync(a, profileId);
    await sync(b, profileId);
    expect((await b.handlers['weights:list']({ profileId }))[0]?.weightKg).toBe(78.2);
    expect((await states(b, 'body_weights'))[0]?.sync_state).toBe('synced');

    await b.handlers['weights:delete']({ profileId, id: weight.id });
    await sync(b, profileId);
    await sync(a, profileId);
    expect(await a.handlers['weights:list']({ profileId })).toEqual([]);
  });

  it('lets the last edit received win, and records the conflict', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const weight = await weigh(a, profileId, 80);
    await sync(a, profileId);
    const b = await download(server, profileId);

    await edit(a, profileId, weight.id, 79);
    await edit(b, profileId, weight.id, 77);
    await sync(a, profileId);
    await sync(b, profileId);
    await sync(a, profileId);

    expect((await a.handlers['weights:list']({ profileId }))[0]?.weightKg).toBe(77);
    expect((await b.handlers['weights:list']({ profileId }))[0]?.weightKg).toBe(77);
    expect(server.state.conflicts).toEqual([
      expect.objectContaining({ table: 'body_weights', recordId: weight.id, kind: 'edit' }),
    ]);

    // Both computers show the notice; each dismisses its own (BACKEND.md §7.4).
    for (const app of [a, b]) {
      expect(await app.handlers['account:notices']({ profileId })).toEqual([
        {
          id: server.state.conflicts[0]?.id,
          table: 'body_weights',
          kind: 'edit',
          recordDate: '2026-10-06',
          occurredAt: '2026-10-07T12:00:00.000Z',
        },
      ]);
    }
    const [notice] = await a.handlers['account:notices']({ profileId });
    await a.handlers['account:dismiss-notice']({ profileId, noticeId: must(notice).id });
    expect(await a.handlers['account:notices']({ profileId })).toEqual([]);
    expect((await a.handlers['account:status']({ profileId })).connection?.notices).toBe(0);
    expect((await b.handlers['account:status']({ profileId })).connection?.notices).toBe(1);
    // A later sync never brings a dismissed notice back.
    await sync(a, profileId);
    expect(await a.handlers['account:notices']({ profileId })).toEqual([]);
  });

  it('keeps a deletion over an edit made from an older version', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const weight = await weigh(a, profileId, 80);
    await sync(a, profileId);
    const b = await download(server, profileId);

    await a.handlers['weights:delete']({ profileId, id: weight.id });
    await sync(a, profileId);
    await edit(b, profileId, weight.id, 75);
    await sync(b, profileId);

    expect(await b.handlers['weights:list']({ profileId })).toEqual([]);
    expect((await states(b, 'body_weights'))[0]?.sync_state).toBe('synced');
    expect(server.state.conflicts.map((c) => c.kind)).toEqual(['delete']);
  });

  it('keeps a local edit not sent yet when a change arrives, then sends it', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const weight = await weigh(a, profileId, 80);
    await sync(a, profileId);
    const b = await download(server, profileId);

    await edit(a, profileId, weight.id, 79);
    await sync(a, profileId);
    await edit(b, profileId, weight.id, 76);
    // The pull would bring 79; B's own edit is not sent yet and stays.
    server.state.fail.set('push', new ValidationError('account.unreachable', 'offline'));
    await sync(b, profileId);
    expect((await b.handlers['weights:list']({ profileId }))[0]?.weightKg).toBe(76);
    await sync(b, profileId);
    await sync(a, profileId);
    expect((await a.handlers['weights:list']({ profileId }))[0]?.weightKg).toBe(76);
  });
});

describe('failures and the status (BACKEND.md §7.3)', () => {
  it('records an offline sync and clears it on the next one', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    await weigh(a, profileId, 80);
    server.state.fail.set('push', new ValidationError('account.unreachable', 'offline'));
    const offline = await sync(a, profileId);
    expect(offline.connection).toMatchObject({
      syncError: 'account.unreachable',
      pendingChanges: 1,
    });
    const online = await sync(a, profileId);
    expect(online.connection).toMatchObject({ syncError: null, pendingChanges: 0 });
  });

  it('asks to sign in again when the session expired', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    server.state.sessions.clear();
    const status = await sync(a, profileId);
    expect(status.connection).toMatchObject({
      needsSignIn: true,
      syncError: 'account.session_expired',
    });
    expect(a.saved.has(profileId)).toBe(false);
  });

  it('refuses to sync a profile that is not connected', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });
    await expect(sync(a, lucas.id)).rejects.toMatchObject({ code: 'account.not_connected' });
  });

  it('syncs every connected profile with a session on the timer', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    await weigh(a, profileId, 80);
    await a.sync.runAll();
    const status = await a.handlers['account:status']({ profileId });
    expect(status.connection?.pendingChanges).toBe(0);
  });

  it('sends everything again after disconnecting and connecting, without conflicts', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    await weigh(a, profileId, 80);
    await sync(a, profileId);
    await a.handlers['account:disconnect']({ profileId });
    expect((await states(a, 'body_weights')).map((r) => [r.sync_state, r.server_version])).toEqual([
      ['pending', null],
    ]);
    await a.handlers['account:connect']({ profileId, email: EMAIL, password: PASSWORD });
    await a.sync.whenIdle();
    expect((await states(a, 'body_weights')).map((r) => r.sync_state)).toEqual(['synced']);
    expect(server.state.conflicts).toEqual([]);
  });
});

describe('measurement types added on both computers', () => {
  it('keeps the oldest id on both', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const b = await download(server, profileId);
    await sql`delete from profile_measurement_types`.execute(a.db);
    await sql`delete from profile_measurement_types`.execute(b.db);
    for (const [app, id] of [
      [a, '01900000-0001-7000-8000-00000000aaaa'],
      [b, '01900000-0002-7000-8000-00000000bbbb'],
    ] as const) {
      await sql`insert into profile_measurement_types
        (id, profile_id, measurement_type_id, sort_order, is_active, created_at, updated_at)
        values (${id}, ${profileId}, ${WAIST}, 1, 1, '2026-10-07T10:00:00.000Z',
          '2026-10-07T10:00:00.000Z')`.execute(app.db);
    }
    await sync(a, profileId);
    await sync(b, profileId);
    await sync(a, profileId);
    for (const app of [a, b]) {
      const { rows } = await sql<{ id: string }>`
        select id from profile_measurement_types`.execute(app.db);
      expect(rows.map((r) => r.id)).toEqual([must(rows[0]).id]);
      expect(rows[0]?.id).toBe('01900000-0001-7000-8000-00000000aaaa');
    }
  });
});

/** Every column but the sync bookkeeping, in id order. */
async function rowsOf(app: Computer, table: string, where: string) {
  const { rows } = await sql<Record<string, unknown>>`
    select * from ${sql.table(table)} where ${sql.raw(where)} order by id`.execute(app.db);
  return rows.map(({ sync_state: _state, server_version: _version, ...row }) => row);
}

describe('nutrition, training, cardio, habits and sleep (alpha.5)', () => {
  it('carries a whole demo history to the other computer, foods included', async () => {
    const server = memoryAccount();
    const today = parseLocalDate('2026-11-03');
    const clock = seedClock(today);
    const a = await computer(server, 1, clock);
    const { profileId } = await seedDemo(a.handlers, clock, today);
    await a.handlers['account:connect']({ profileId, email: EMAIL, password: PASSWORD });
    await a.sync.whenIdle();
    let status = await sync(a, profileId);
    for (let round = 0; round < 5 && status.connection?.pendingChanges; round += 1) {
      status = await sync(a, profileId);
    }
    expect(status.connection).toMatchObject({ syncError: null, pendingChanges: 0 });

    const b = await download(server, profileId);
    const owned = `profile_id = '${profileId}'`;
    for (const table of SYNC_TABLES_ROUTINE) {
      const where =
        table === 'meal_template_items'
          ? `meal_template_id in (select id from meal_templates where ${owned})`
          : owned;
      const expected = await rowsOf(a, table, where);
      expect(await rowsOf(b, table, where), table).toEqual(expected);
      if (!['exercises', 'profile_exercise_settings'].includes(table)) {
        expect(expected.length, table).toBeGreaterThan(0);
      }
    }
    const used = `id in (select food_id from food_logs union select food_id from meal_template_items)`;
    const foods = await rowsOf(b, 'foods', used);
    expect(foods.length).toBeGreaterThan(0);
    expect(
      await rowsOf(a, 'foods', `${used} and id in (${foods.map((f) => `'${f['id']}'`).join(',')})`),
    ).toEqual(foods);
    expect((await b.handlers['account:status']({ profileId })).connection?.pendingChanges).toBe(0);

    // A template's items travel with it: changing one marks the template (migration 0034).
    await sql`update meal_template_items set quantity = quantity + 1`.execute(b.db);
    const { rows } = await sql<{ sync_state: string }>`
      select distinct sync_state from meal_templates`.execute(b.db);
    expect(rows).toEqual([{ sync_state: 'pending' }]);
  }, 120_000);

  it('keeps the oldest of two records of the same night, with a notice', async () => {
    const server = memoryAccount();
    const { a, profileId } = await connected(server);
    const b = await download(server, profileId);
    const night = {
      profileId,
      sleepDate: '2026-10-06',
      bedTime: '2026-10-06T02:00:00.000Z',
      sleepTime: null,
      wakeTime: '2026-10-06T09:30:00.000Z',
      quality: null,
      notes: null,
    };
    const first = await a.handlers['sleep:register'](night);
    await b.handlers['sleep:register']({ ...night, quality: 4 });
    for (const app of [a, b, b, a]) await sync(app, profileId);

    for (const app of [a, b]) {
      const nights = await app.handlers['sleep:list']({ profileId });
      expect(nights.map((n) => n.id)).toEqual([first.id]);
      const status = await app.handlers['account:status']({ profileId });
      expect(status.connection?.pendingChanges).toBe(0);
    }
    expect(await b.handlers['account:notices']({ profileId })).toEqual([
      expect.objectContaining({ table: 'sleep_logs', kind: 'duplicate', recordDate: '2026-10-06' }),
    ]);
  });
});
