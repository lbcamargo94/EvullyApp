import type { AccountExport } from '@evully/contracts';
import { LEGAL_VERSION } from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import type { ExportFiles } from '../src/modules/exports/ports/export-ports';
import { ipcChannels } from '../src/shared/ipc-channels';
import { HttpAccountApi, type HttpFetch } from '../src/modules/sync/adapters/http-account-api';
import type { SessionTokenStore } from '../src/modules/sync/ports/account-ports';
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
  sequentialIds,
} from './helpers';

// Export, deletion and consent of the account from the desktop (BACKEND.md §6, §14).

const person = { birthDate: null, sex: null, heightCm: null } as const;
const EMAIL = 'ana@example.com';
const PASSWORD = 'correct horse battery';
type Server = ReturnType<typeof memoryAccount>;

const opened: { dispose: () => Promise<void> }[] = [];

afterEach(async () => {
  for (const app of opened.splice(0)) await app.dispose();
});

function savedFiles() {
  const files: { name: string; content: string }[] = [];
  const exportFiles: ExportFiles = {
    ...noExportFiles,
    saveJson: async (name, content) => {
      files.push({ name, content });
      return name;
    },
  };
  return { files, exportFiles };
}

async function computer(server: Server, device: number, exportFiles = noExportFiles) {
  const saved = new Map<string, string>();
  const tokens: SessionTokenStore = {
    available: () => true,
    read: async (id) => saved.get(id) ?? null,
    save: async (id, token) => void saved.set(id, token),
    remove: async (id) => void saved.delete(id),
  };
  const app = await createTestApp(
    fixedClock(),
    noDialogs,
    noImportFiles,
    { restart: () => undefined },
    exportFiles,
    noTransferFiles,
    noHealthFiles,
    memoryCoach(),
    { available: server.available, api: server.api, google: server.google, tokens },
    sequentialIds(device),
  );
  const result = { ...app, saved };
  opened.push(result);
  return result;
}

type Computer = Awaited<ReturnType<typeof computer>>;

async function connected(app: Computer, name: string): Promise<string> {
  const profile = await app.handlers['profiles:create']({ name, ...person });
  await app.handlers['account:connect']({
    profileId: profile.id,
    email: EMAIL,
    password: PASSWORD,
  });
  await app.sync.whenIdle();
  return profile.id;
}

describe('account export', () => {
  it('saves what the server keeps about the account as JSON', async () => {
    const server = memoryAccount();
    const { files, exportFiles } = savedFiles();
    const a = await computer(server, 1, exportFiles);
    const profileId = await connected(a, 'Lucas');

    expect(await a.handlers['account:export']({ profileId })).toEqual({
      fileName: 'evully-conta-2026-10-07.json',
    });
    const data = JSON.parse(files[0]?.content ?? '') as AccountExport;
    expect(data.account.email).toBe(EMAIL);
    expect(data.profiles[0]?.records).toEqual(
      expect.arrayContaining([expect.objectContaining({ table: 'profiles' })]),
    );
  });

  it('returns null when the save dialog is cancelled', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const profileId = await connected(a, 'Lucas');
    expect(await a.handlers['account:export']({ profileId })).toBeNull();
  });

  it('needs a connected profile with its session', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const local = await a.handlers['profiles:create']({ name: 'Local', ...person });
    await expect(a.handlers['account:export']({ profileId: local.id })).rejects.toMatchObject({
      code: 'account.not_connected',
    });
    const profileId = await connected(a, 'Lucas');
    a.saved.delete(profileId);
    await expect(a.handlers['account:export']({ profileId })).rejects.toMatchObject({
      code: 'account.session_expired',
    });
  });
});

describe('account deletion', () => {
  it('sends the code, then every profile of the account here goes back to local only', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const lucas = await connected(a, 'Lucas');
    const maria = await connected(a, 'Maria');

    expect(await a.handlers['account:deletion-code']({ profileId: lucas })).toBeNull();
    expect(
      await a.handlers['account:delete']({ profileId: lucas, code: server.state.deletionCode }),
    ).toEqual({ dueAt: '2026-11-06T10:00:00.000Z' });

    for (const profileId of [lucas, maria]) {
      expect((await a.handlers['account:status']({ profileId })).connection).toBeNull();
      expect(a.saved.has(profileId)).toBe(false);
    }
    // Nothing local is deleted.
    expect(await a.handlers['profiles:get']({ id: maria })).toMatchObject({ name: 'Maria' });
  });

  it('keeps the connection when the code is wrong', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const profileId = await connected(a, 'Lucas');
    await expect(a.handlers['account:delete']({ profileId, code: '999999' })).rejects.toMatchObject(
      { code: 'account.deletion_code_invalid' },
    );
    expect((await a.handlers['account:status']({ profileId })).connection).not.toBeNull();
  });

  it('takes only a 6-digit code over IPC', () => {
    const input = ipcChannels['account:delete'].input;
    const profileId = '0190a000-0000-7000-8000-000000000001';
    expect(input.safeParse({ profileId, code: '123456' }).success).toBe(true);
    for (const code of ['12', '12345a', '1234567']) {
      expect(input.safeParse({ profileId, code }).success).toBe(false);
    }
  });

  it('shows the date after signing in again, blocks sync, and syncs once cancelled', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const lucas = await connected(a, 'Lucas');
    await a.handlers['account:delete']({ profileId: lucas, code: server.state.deletionCode });

    await a.handlers['account:connect']({ profileId: lucas, email: EMAIL, password: PASSWORD });
    await a.sync.whenIdle();
    expect(await a.handlers['account:deletion']({ profileId: lucas })).toEqual({
      dueAt: '2026-11-06T10:00:00.000Z',
    });
    expect((await a.handlers['account:status']({ profileId: lucas })).connection?.syncError).toBe(
      'account.deletion_pending',
    );

    await a.handlers['account:cancel-deletion']({ profileId: lucas });
    await a.sync.whenIdle();
    expect(await a.handlers['account:deletion']({ profileId: lucas })).toEqual({ dueAt: null });
    const status = await a.handlers['account:status']({ profileId: lucas });
    expect(status.connection).toMatchObject({ syncError: null, pendingChanges: 0 });
  });
});

describe('terms of use and privacy policy', () => {
  it('pauses the sync until the account accepts, then syncs', async () => {
    const server = memoryAccount();
    server.state.consents.delete('0190a000-0000-7000-8000-00000000a001');
    const app = await computer(server, 1);
    const profileId = await connected(app, 'Ana');
    const paused = await app.handlers['account:status']({ profileId });
    expect(paused.connection?.syncError).toBe('account.consent_pending');

    const status = await app.handlers['account:accept-terms']({ profileId });
    expect(server.state.consents.get('0190a000-0000-7000-8000-00000000a001')).toBe(LEGAL_VERSION);
    expect(status.connection).toBeDefined();
    await app.sync.whenIdle();
    const after = await app.handlers['account:status']({ profileId });
    expect(after.connection).toMatchObject({ syncError: null, pendingChanges: 0 });
  });

  it('needs a connected profile', async () => {
    const app = await computer(memoryAccount(), 1);
    const profile = await app.handlers['profiles:create']({ name: 'Ana', ...person });
    await expect(
      app.handlers['account:accept-terms']({ profileId: profile.id }),
    ).rejects.toMatchObject({ code: 'account.not_connected' });
  });
});

describe('deletion over HTTP', () => {
  const BASE = 'http://127.0.0.1:3000';

  function fakeFetch(status: number, body: unknown) {
    const requests: { url: string; init: RequestInit }[] = [];
    const fetch: HttpFetch = (url, init) => {
      requests.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    };
    return { fetch, requests };
  }

  it('confirms with the code and returns the due date', async () => {
    const ok = fakeFetch(200, { dueAt: '2027-02-09T12:00:00.000Z' });
    const api = new HttpAccountApi(BASE, ok.fetch);
    expect(await api.confirmDeletion('tok', '123456')).toBe('2027-02-09T12:00:00.000Z');
    expect(ok.requests[0]?.url).toBe(`${BASE}/v1/account/deletion`);
    expect(ok.requests[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(ok.requests[0]?.init.body))).toEqual({ code: '123456' });
  });

  it('cancels with DELETE', async () => {
    const ok = fakeFetch(200, {});
    await new HttpAccountApi(BASE, ok.fetch).cancelDeletion('tok');
    expect(ok.requests[0]?.init.method).toBe('DELETE');
  });

  it('refuses an export in another format', async () => {
    const api = new HttpAccountApi(BASE, fakeFetch(200, { format: 'other' }).fetch);
    await expect(api.exportAccount('tok')).rejects.toMatchObject({ code: 'account.server_error' });
  });

  it('accepts the terms version with a POST', async () => {
    const ok = fakeFetch(200, {});
    await new HttpAccountApi(BASE, ok.fetch).acceptConsent('tok', LEGAL_VERSION);
    expect(ok.requests[0]?.url).toBe(`${BASE}/v1/account/consents`);
    expect(ok.requests[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(ok.requests[0]?.init.body))).toEqual({ version: LEGAL_VERSION });
  });

  it.each([
    [409, { code: 'account.consent_pending' }, 'account.consent_pending'],
    [422, { code: 'account.consent_outdated' }, 'account.consent_outdated'],
  ])('maps consent %i %o to %s', async (status, body, code) => {
    const api = new HttpAccountApi(BASE, fakeFetch(status, body).fetch);
    await expect(api.acceptConsent('tok', LEGAL_VERSION)).rejects.toMatchObject({ code });
  });

  it.each([
    [409, { code: 'account.deletion_pending' }, 'account.deletion_pending'],
    [409, { code: 'account.deletion_code_wait' }, 'account.deletion_code_wait'],
    [422, { code: 'account.deletion_code_invalid' }, 'account.deletion_code_invalid'],
    [404, { code: 'account.deletion_not_found' }, 'account.deletion_not_found'],
  ])('maps %i %o to %s', async (status, body, code) => {
    const api = new HttpAccountApi(BASE, fakeFetch(status, body).fetch);
    await expect(api.sendDeletionCode('tok')).rejects.toMatchObject({ code });
  });
});
