import { LOCAL_ONLY_TABLES, SYNC_TABLES, ValidationError } from '@evully/domain';
import { sql } from 'kysely';
import { describe, expect, it } from 'vitest';
import { HttpAccountApi, type HttpFetch } from '../src/modules/sync/adapters/http-account-api';
import {
  createTestApp,
  fixedClock,
  memoryAccount,
  memoryCoach,
  noDialogs,
  noExportFiles,
  noHealthFiles,
  noImportFiles,
  noTransferFiles,
} from './helpers';

const PASSWORD = 'correct horse battery';
const person = { birthDate: null, sex: null, heightCm: null } as const;

async function setup(available = true) {
  const account = memoryAccount(available);
  const app = await createTestApp(
    fixedClock(),
    noDialogs,
    noImportFiles,
    { restart: () => undefined },
    noExportFiles,
    noTransferFiles,
    noHealthFiles,
    memoryCoach(),
    account,
  );
  const lucas = await app.handlers['profiles:create']({ name: 'Lucas', ...person });
  const ana = await app.handlers['profiles:create']({ name: 'Ana', ...person });
  return { ...app, account, lucas, ana };
}

type TestApp = Awaited<ReturnType<typeof setup>>;

/** Connects and waits for the first sync it starts in the background. */
async function connect(
  handlers: TestApp['handlers'],
  profileId: string,
  email = 'ana@example.com',
  sync?: TestApp['sync'],
) {
  const status = await handlers['account:connect']({ profileId, email, password: PASSWORD });
  await sync?.whenIdle();
  return status;
}

describe('account section availability (README §29.3)', () => {
  it('is hidden without EVULLY_API_URL and calls nothing', async () => {
    const { handlers, lucas, account, dispose } = await setup(false);
    try {
      expect(await handlers['account:status']({ profileId: lucas.id })).toEqual({
        available: false,
        connection: null,
      });
      await expect(connect(handlers, lucas.id)).rejects.toMatchObject({
        code: 'account.unavailable',
      });
      await expect(
        handlers['account:sign-up']({ name: 'Ana', email: 'ana@example.com', password: PASSWORD }),
      ).rejects.toMatchObject({ code: 'account.unavailable' });
      expect(account.state.calls).toEqual([]);
    } finally {
      await dispose();
    }
  });
});

describe('connecting a profile (BACKEND.md §7.2)', () => {
  it('signs in, registers the device, connects and keeps the token out of the status', async () => {
    const { handlers, db, lucas, account, dispose } = await setup();
    try {
      const status = await connect(handlers, lucas.id);
      expect(status).toEqual({
        available: true,
        connection: {
          accountName: 'Ana Souza',
          accountEmail: 'ana@example.com',
          connectedAt: '2026-10-07T10:00:05.000Z',
          needsSignIn: false,
          lastSyncedAt: null,
          pendingChanges: expect.any(Number) as number,
          syncError: null,
          notices: 0,
        },
      });
      const token = account.saved.get(lucas.id) ?? '';
      expect(account.state.sessions.has(token)).toBe(true);
      expect(JSON.stringify(status)).not.toContain(token);
      expect(account.state.calls.slice(0, 4)).toEqual([
        'signIn',
        'me',
        'registerDevice',
        'connectProfile',
      ]);
      expect(account.state.profiles.get(lucas.id)).toBe('0190a000-0000-7000-8000-00000000a001');

      const row = await db
        .selectFrom('sync_connections')
        .selectAll()
        .where('profile_id', '=', lucas.id)
        .executeTakeFirstOrThrow();
      expect(row).toMatchObject({ account_email: 'ana@example.com', pull_cursor: null });
      // The token is never written to the database.
      const dump = JSON.stringify(await db.selectFrom('sync_connections').selectAll().execute());
      expect(dump).not.toContain(token);
    } finally {
      await dispose();
    }
  });

  it('shows the connection only on its own profile', async () => {
    const { handlers, lucas, ana, dispose } = await setup();
    try {
      await connect(handlers, lucas.id);
      expect((await handlers['account:status']({ profileId: ana.id })).connection).toBeNull();
    } finally {
      await dispose();
    }
  });

  it('reuses the device id for the same account and keeps accounts apart', async () => {
    const { handlers, db, lucas, ana, account, dispose } = await setup();
    try {
      await connect(handlers, lucas.id, 'ana@example.com');
      await connect(handlers, ana.id, 'ana@example.com');
      const rows = await db.selectFrom('sync_connections').select('device_id').execute();
      expect(new Set(rows.map((r) => r.device_id)).size).toBe(1);
      expect(account.state.devices.size).toBe(1);
    } finally {
      await dispose();
    }
  });

  it('signs in again with the same account only, ending the old session', async () => {
    const { handlers, lucas, account, dispose } = await setup();
    try {
      await connect(handlers, lucas.id);
      const first = account.saved.get(lucas.id) ?? '';
      await expect(connect(handlers, lucas.id, 'bia@example.com')).rejects.toMatchObject({
        code: 'account.other_account',
      });
      expect(account.state.sessions.size).toBe(1);
      expect(account.saved.get(lucas.id)).toBe(first);

      await connect(handlers, lucas.id);
      expect(account.state.sessions.has(first)).toBe(false);
      expect(account.state.sessions.size).toBe(1);
    } finally {
      await dispose();
    }
  });

  it('ends the new session and saves nothing when a step after the sign-in fails', async () => {
    const { handlers, lucas, account, dispose } = await setup();
    try {
      account.state.fail.set(
        'connectProfile',
        new ValidationError('account.unreachable', 'offline'),
      );
      await expect(connect(handlers, lucas.id)).rejects.toMatchObject({
        code: 'account.unreachable',
      });
      expect(account.state.calls.at(-1)).toBe('signOut');
      expect(account.state.sessions.size).toBe(0);
      expect(account.saved.size).toBe(0);
      expect((await handlers['account:status']({ profileId: lucas.id })).connection).toBeNull();
    } finally {
      await dispose();
    }
  });

  it('refuses to connect when Windows cannot encrypt the token', async () => {
    const { handlers, lucas, account, dispose } = await setup();
    try {
      account.state.encryption = false;
      await expect(connect(handlers, lucas.id)).rejects.toMatchObject({
        code: 'account.encryption_unavailable',
      });
      expect(account.state.calls).toEqual([]);
    } finally {
      await dispose();
    }
  });

  it('asks to sign in again when the token is gone (restored backup)', async () => {
    const { handlers, lucas, account, dispose } = await setup();
    try {
      await connect(handlers, lucas.id);
      account.saved.clear();
      const status = await handlers['account:status']({ profileId: lucas.id });
      expect(status.connection?.needsSignIn).toBe(true);
    } finally {
      await dispose();
    }
  });
});

describe('disconnecting (BACKEND.md §7.2)', () => {
  it('ends the session and forgets the token, even offline', async () => {
    const { handlers, lucas, account, dispose } = await setup();
    try {
      await connect(handlers, lucas.id);
      account.state.fail.set('signOut', new ValidationError('account.unreachable', 'offline'));
      const status = await handlers['account:disconnect']({ profileId: lucas.id });
      expect(status).toEqual({ available: true, connection: null });
      expect(account.saved.size).toBe(0);
    } finally {
      await dispose();
    }
  });

  it('removes the token and the connection when the profile is deleted for good', async () => {
    const { handlers, db, lucas, account, dispose } = await setup();
    try {
      await connect(handlers, lucas.id);
      await handlers['profiles:archive']({ id: lucas.id });
      await handlers['profiles:delete-permanently']({ id: lucas.id, confirmName: 'Lucas' });
      expect(account.saved.has(lucas.id)).toBe(false);
      expect(account.state.sessions.size).toBe(0);
      expect(await db.selectFrom('sync_connections').selectAll().execute()).toEqual([]);
    } finally {
      await dispose();
    }
  });
});

describe('sync columns (migration 0032)', () => {
  it('covers every table: synced ones start pending, the others have no columns', async () => {
    const { db, lucas, dispose } = await setup();
    try {
      const { rows } = await sql<{ name: string }>`
        SELECT name FROM sqlite_master WHERE type = 'table'
        AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'kysely_%' AND name NOT IN ('sync_connections', 'sync_notices')
      `.execute(db);
      const tables = rows.map((r) => r.name).sort();
      expect(tables).toEqual([...SYNC_TABLES, ...LOCAL_ONLY_TABLES].sort());

      for (const table of tables) {
        const columns = await sql<{ name: string }>`
          SELECT name FROM pragma_table_info(${table})
        `.execute(db);
        const names = columns.rows.map((c) => c.name);
        const synced = (SYNC_TABLES as readonly string[]).includes(table);
        expect(names.includes('sync_state'), table).toBe(synced);
        expect(names.includes('server_version'), table).toBe(synced);
      }
      const profile = await db
        .selectFrom('profiles')
        .select(['sync_state', 'server_version'])
        .where('id', '=', lucas.id)
        .executeTakeFirstOrThrow();
      expect(profile).toEqual({ sync_state: 'pending', server_version: null });
    } finally {
      await dispose();
    }
  });
});

describe('HTTP account API (BACKEND.md §6)', () => {
  const BASE = 'http://127.0.0.1:3000';

  function fakeFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
    const requests: { url: string; init: RequestInit }[] = [];
    const fetch: HttpFetch = (url, init) => {
      requests.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
    };
    return { fetch, requests };
  }

  it('returns the token from set-auth-token and sends it as Bearer', async () => {
    const signIn = fakeFetch(200, { token: 'raw' }, { 'set-auth-token': 'tok.sig' });
    expect(await new HttpAccountApi(BASE, signIn.fetch).signIn('a@b.co', PASSWORD)).toBe('tok.sig');
    expect(signIn.requests[0]?.url).toBe(`${BASE}/v1/auth/sign-in/email`);

    const me = fakeFetch(200, {
      id: '0190a000-0000-7000-8000-00000000a001',
      name: 'Ana',
      email: 'ana@example.com',
      emailVerified: true,
      households: [],
      deletionDueAt: null,
      consentPending: false,
    });
    await new HttpAccountApi(BASE, me.fetch).me('tok.sig');
    expect(me.requests[0]?.init.headers).toMatchObject({ authorization: 'Bearer tok.sig' });
  });

  it.each([
    [401, { code: 'INVALID_EMAIL_OR_PASSWORD' }, 'sign-in', 'account.invalid_credentials'],
    [403, { code: 'EMAIL_NOT_VERIFIED' }, 'sign-in', 'account.email_not_verified'],
    [403, { code: 'SIGNUP_NOT_ALLOWED' }, 'sign-up', 'account.signup_not_allowed'],
    [400, { code: 'INVALID_OTP' }, 'verify', 'account.invalid_code'],
    [429, {}, 'sign-in', 'account.rate_limited'],
    [401, { code: 'http.401' }, 'me', 'account.session_expired'],
    [409, { code: 'profile.taken' }, 'connect', 'account.profile_taken'],
    [500, { code: 'internal' }, 'me', 'account.server_error'],
  ])('maps %i %j on %s to %s, without the password', async (status, body, call, code) => {
    const api = new HttpAccountApi(BASE, fakeFetch(status, body).fetch);
    const calls: Record<string, () => Promise<unknown>> = {
      'sign-in': () => api.signIn('ana@example.com', PASSWORD),
      'sign-up': () => api.signUp({ name: 'Ana', email: 'ana@example.com', password: PASSWORD }),
      verify: () => api.verifyEmail({ email: 'ana@example.com', code: '123456' }),
      me: () => api.me('tok.sig'),
      connect: () => api.connectProfile('tok.sig', '0190a000-0000-7000-8000-000000000001', 'h'),
    };
    const error = await calls[call]?.().catch((e: unknown) => e);
    expect(error).toMatchObject({ code });
    expect(String((error as Error).message)).not.toContain(PASSWORD);
    expect(String((error as Error).message)).not.toContain('ana@example.com');
  });

  it('reports an unreachable server and a malformed answer by code', async () => {
    const offline = new HttpAccountApi(BASE, () => Promise.reject(new Error('ECONNREFUSED')));
    await expect(offline.me('tok.sig')).rejects.toMatchObject({ code: 'account.unreachable' });
    const malformed = new HttpAccountApi(BASE, fakeFetch(200, { email: 'ana@example.com' }).fetch);
    const error = await malformed.me('tok.sig').catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'account.server_error' });
    expect(String((error as Error).message)).not.toContain('ana@example.com');
  });

  it('sends a push with its Idempotency-Key and reads the pull page', async () => {
    const profileId = '0190a000-0000-7000-8000-000000000001';
    const push = fakeFetch(200, { results: [], conflicts: 0 });
    const input = {
      profileId,
      deviceId: '0190a000-0000-7000-8000-000000000002',
      changes: [],
    };
    await new HttpAccountApi(BASE, push.fetch).push('tok.sig', input, 'key-0001');
    expect(push.requests[0]?.url).toBe(`${BASE}/v1/sync/push`);
    expect(push.requests[0]?.init.headers).toMatchObject({
      authorization: 'Bearer tok.sig',
      'idempotency-key': 'key-0001',
    });

    const pull = fakeFetch(200, { changes: [], notices: [], nextCursor: 7, hasMore: false });
    const page = await new HttpAccountApi(BASE, pull.fetch).pull('tok.sig', profileId, 7);
    expect(page).toEqual({ changes: [], notices: [], nextCursor: 7, hasMore: false });
    expect(pull.requests[0]?.url).toBe(`${BASE}/v1/sync/pull?profileId=${profileId}&cursor=7`);
  });

  it.each([
    [422, 'sync.invalid_reference', 'account.sync_refused'],
    [409, 'sync.record_taken', 'account.sync_refused'],
    [404, 'profile.not_found', 'account.profile_not_found'],
    [404, 'device.not_found', 'account.device_not_found'],
  ])('maps a sync refusal %i %s to %s', async (status, apiCode, code) => {
    const api = new HttpAccountApi(BASE, fakeFetch(status, { code: apiCode }).fetch);
    await expect(
      api.pull('tok.sig', '0190a000-0000-7000-8000-000000000001', 0),
    ).rejects.toMatchObject({ code });
  });
});
