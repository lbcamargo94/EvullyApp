import { NotFoundError } from '@evully/domain';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileCoachSecretStore } from '../src/modules/coach/adapters/file-coach-secret-store';
import { OPENAI_API, OpenAIProvider } from '../src/modules/coach/adapters/openai-provider';
import {
  createTestApp,
  fixedClock,
  memoryCoach,
  noDialogs,
  noExportFiles,
  noImportFiles,
} from './helpers';

const person = { birthDate: null, sex: null, heightCm: null };
const KEY = 'sk-test-0123456789abcdefghij';

describe('coach settings and connection (README §21.5)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  const setup = async (
    coach: ReturnType<typeof memoryCoach> & { available?: boolean } = memoryCoach({
      ok: true,
      modelIds: ['gpt-x', 'whisper-1'],
    }),
  ) => {
    const app = await createTestApp(
      fixedClock('2026-11-27T12:00:00.000Z', '2026-11-27'),
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      coach,
    );
    dispose = app.dispose;
    const lucas = await app.handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await app.handlers['profiles:create']({ ...person, name: 'Ana' });
    return { ...app, coach, lucas, ana };
  };

  it('starts off; turning it on records the consent once', async () => {
    const { handlers, lucas } = await setup();
    expect(await handlers['coach:settings']({ profileId: lucas.id })).toEqual({
      available: true,
      enabled: false,
      consentAcceptedAt: null,
      provider: 'openai',
      model: null,
      hasKey: false,
      encryptionAvailable: true,
    });
    const on = await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    expect(on.consentAcceptedAt).toBe('2026-11-27T12:00:00.000Z');
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: false });
    const again = await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    expect(again.consentAcceptedAt).toBe('2026-11-27T12:00:00.000Z');
  });

  it('refuses the key and the test while the Coach is off', async () => {
    const { handlers, lucas, coach } = await setup();
    await expect(
      handlers['coach:save-key']({ profileId: lucas.id, apiKey: KEY }),
    ).rejects.toMatchObject({ code: 'coach.disabled' });
    await expect(handlers['coach:test-connection']({ profileId: lucas.id })).rejects.toMatchObject({
      code: 'coach.disabled',
    });
    expect(coach.state.calls).toBe(0);
  });

  it('saves the key without returning it and tests the connection with no tokens', async () => {
    const { handlers, lucas, coach, db } = await setup();
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    const noKey = await handlers['coach:test-connection']({ profileId: lucas.id });
    expect(noKey).toMatchObject({ ok: false, error: 'no_key' });
    expect(coach.state.calls).toBe(0);

    const saved = await handlers['coach:save-key']({ profileId: lucas.id, apiKey: KEY });
    expect(saved.hasKey).toBe(true);
    expect(JSON.stringify(saved)).not.toContain(KEY);
    expect(coach.state.keys.get(lucas.id)).toBe(KEY);

    const ok = await handlers['coach:test-connection']({ profileId: lucas.id });
    expect(ok).toEqual({
      ok: true,
      error: null,
      models: ['gpt-x'],
      checkedAt: '2026-11-27T12:00:00.000Z',
    });
    coach.state.check = { ok: false, error: 'invalid_key' };
    expect(await handlers['coach:test-connection']({ profileId: lucas.id })).toMatchObject({
      ok: false,
      error: 'invalid_key',
      models: [],
    });

    const usage = await handlers['coach:usage']({ profileId: lucas.id });
    expect(usage.entries.map((e) => [e.purpose, e.ok, e.error])).toEqual([
      ['connection_test', false, 'invalid_key'],
      ['connection_test', true, null],
    ]);
    expect(usage.last30Days).toEqual({ calls: 2, failed: 1, inputTokens: 0, outputTokens: 0 });
    // The key is never in the database.
    const dump = JSON.stringify(await db.selectFrom('settings').selectAll().execute());
    expect(dump).not.toContain(KEY);

    const model = await handlers['coach:set-model']({ profileId: lucas.id, model: 'gpt-x' });
    expect(model.model).toBe('gpt-x');
    const removed = await handlers['coach:remove-key']({ profileId: lucas.id });
    expect(removed.hasKey).toBe(false);
  });

  it('stays hidden while not offered: nothing turns it on or calls out', async () => {
    const { handlers, lucas, coach } = await setup({
      ...memoryCoach({ ok: true, modelIds: ['gpt-x'] }),
      available: false,
    });
    expect(await handlers['coach:settings']({ profileId: lucas.id })).toMatchObject({
      available: false,
      enabled: false,
    });
    await expect(
      handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true }),
    ).rejects.toMatchObject({ code: 'coach.unavailable' });
    await expect(handlers['coach:test-connection']({ profileId: lucas.id })).rejects.toMatchObject({
      code: 'coach.unavailable',
    });
    // Turning it off is always allowed.
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: false });
    expect(coach.state.calls).toBe(0);
  });

  it('refuses to save a key when Windows cannot protect it', async () => {
    const { handlers, lucas } = await setup(memoryCoach(undefined, false));
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    await expect(
      handlers['coach:save-key']({ profileId: lucas.id, apiKey: KEY }),
    ).rejects.toMatchObject({ code: 'coach.encryption_unavailable' });
  });

  it('isolates profiles (README §6.1)', async () => {
    const { handlers, lucas, ana } = await setup();
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    await handlers['coach:save-key']({ profileId: lucas.id, apiKey: KEY });
    await handlers['coach:test-connection']({ profileId: lucas.id });
    expect(await handlers['coach:settings']({ profileId: ana.id })).toMatchObject({
      enabled: false,
      hasKey: false,
    });
    expect((await handlers['coach:usage']({ profileId: ana.id })).entries).toEqual([]);
    await expect(
      handlers['coach:settings']({ profileId: '00000000-0000-7000-8000-000000000000' }),
    ).rejects.toThrow(NotFoundError);
  });

  it('removes the key when the profile is deleted for good', async () => {
    const { handlers, lucas, coach } = await setup();
    await handlers['coach:set-enabled']({ profileId: lucas.id, enabled: true });
    await handlers['coach:save-key']({ profileId: lucas.id, apiKey: KEY });
    await handlers['profiles:archive']({ id: lucas.id });
    await handlers['profiles:delete-permanently']({ id: lucas.id, confirmName: 'Lucas' });
    expect(coach.state.keys.has(lucas.id)).toBe(false);
  });
});

describe('OpenAI provider (README §21.3)', () => {
  const answer = (status: number, body: unknown) => async () =>
    new Response(JSON.stringify(body), { status });

  it('lists the models with the key only in the Authorization header', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const provider = new OpenAIProvider(async (url, init) => {
      seen = { url, init };
      return answer(200, { data: [{ id: 'gpt-x' }, { id: 'o3' }] })();
    });
    expect(await provider.checkKey(KEY)).toEqual({ ok: true, modelIds: ['gpt-x', 'o3'] });
    expect(seen).toMatchObject({
      url: `${OPENAI_API}/models`,
      init: { method: 'GET', headers: { Authorization: `Bearer ${KEY}` } },
    });
    expect(OPENAI_API).toBe('https://api.openai.com/v1');
  });

  it('turns failures into stable codes', async () => {
    const cases: [number, string][] = [
      [401, 'invalid_key'],
      [403, 'no_access'],
      [429, 'rate_limited'],
      [500, 'provider_error'],
    ];
    for (const [status, error] of cases)
      expect(await new OpenAIProvider(answer(status, {})).checkKey(KEY)).toEqual({
        ok: false,
        error,
      });
    expect(await new OpenAIProvider(answer(200, { nope: 1 })).checkKey(KEY)).toEqual({
      ok: false,
      error: 'provider_error',
    });
    const offline = new OpenAIProvider(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await offline.checkKey(KEY)).toEqual({ ok: false, error: 'network' });
  });
});

describe('coach key file (SECURITY.md §2.5)', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  /** Reversible stand-in for safeStorage, so the test can see the file is not the key. */
  const fakeEncryption = (available = true) => ({
    isEncryptionAvailable: () => available,
    encryptString: (plain: string) => Buffer.from([...plain].reverse().join(''), 'utf8'),
    decryptString: (data: Buffer) => [...data.toString('utf8')].reverse().join(''),
  });
  const id = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

  it('stores one encrypted file per profile and removes it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'evully-secrets-'));
    dirs.push(dir);
    const store = new FileCoachSecretStore(join(dir, 'secrets'), fakeEncryption());
    expect(await store.has(id)).toBe(false);
    await store.save(id, KEY);
    expect(readdirSync(join(dir, 'secrets'))).toEqual([`coach-${id}.bin`]);
    expect(readFileSync(join(dir, 'secrets', `coach-${id}.bin`), 'utf8')).not.toContain(KEY);
    expect(await store.read(id)).toBe(KEY);
    await store.remove(id);
    expect(await store.has(id)).toBe(false);
    await store.remove(id);
  });

  it('refuses ids that are not UUIDs and cannot read without encryption', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'evully-secrets-'));
    dirs.push(dir);
    const store = new FileCoachSecretStore(dir, fakeEncryption());
    await expect(store.save('../evil', KEY)).rejects.toThrow('Invalid profile id');
    await store.save(id, KEY);
    const locked = new FileCoachSecretStore(dir, fakeEncryption(false));
    expect(await locked.read(id)).toBeNull();
    await expect(locked.save(id, KEY)).rejects.toThrow('Encryption unavailable');
  });
});
