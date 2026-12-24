import { afterEach, describe, expect, it } from 'vitest';
import { HttpAccountApi, type HttpFetch } from '../src/modules/sync/adapters/http-account-api';
import { LoopbackGoogleSignIn } from '../src/modules/sync/adapters/loopback-google-sign-in';
import type { Clock } from '../src/modules/shared/ports';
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

// Google sign-in on the desktop (BACKEND.md §6): the browser part is faked
// in the use cases and real (a loopback server) in the adapter tests.

const person = { birthDate: null, sex: null, heightCm: null } as const;
type Server = ReturnType<typeof memoryAccount>;

const opened: { dispose: () => Promise<void> }[] = [];

afterEach(async () => {
  for (const app of opened.splice(0)) await app.dispose();
});

function movingClock(start = '2026-10-07T10:00:00.000Z') {
  let now = Date.parse(start);
  const clock: Clock = { ...fixedClock(), nowIso: () => new Date(now).toISOString() };
  return { clock, advanceMinutes: (minutes: number) => void (now += minutes * 60_000) };
}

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
    noHealthFiles,
    memoryCoach(),
    { available: server.available, api: server.api, google: server.google, tokens },
    sequentialIds(device),
  );
  const result = { ...app, saved };
  opened.push(result);
  return result;
}

describe('connecting with Google (BACKEND.md §6)', () => {
  it('connects the profile with the Google session and syncs it', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });
    expect(await a.handlers['account:google-available'](undefined)).toBe(true);

    const status = await a.handlers['account:connect-google']({ profileId: lucas.id });
    await a.sync.whenIdle();
    expect(status.connection).toMatchObject({
      accountEmail: 'ana@example.com',
      needsSignIn: false,
    });
    expect(server.state.calls).toContain('signInWithGoogle');
    expect(server.state.calls).not.toContain('signIn');
    expect(a.saved.get(lucas.id)).toMatch(/^ana@example\.com\|/);
    expect(server.state.records.has(`profiles:${lucas.id}`)).toBe(true);
  });

  it('reports a cancelled or refused sign-in by code and saves nothing', async () => {
    const server = memoryAccount();
    const a = await computer(server, 1);
    const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });

    server.state.googleEmail = null;
    await expect(
      a.handlers['account:connect-google']({ profileId: lucas.id }),
    ).rejects.toMatchObject({ code: 'account.google_cancelled' });

    server.state.googleEmail = 'stranger@example.com';
    await expect(
      a.handlers['account:connect-google']({ profileId: lucas.id }),
    ).rejects.toMatchObject({ code: 'account.signup_not_allowed' });
    expect(a.saved.size).toBe(0);
    expect((await a.handlers['account:status']({ profileId: lucas.id })).connection).toBeNull();
  });

  it('is off without a Google client or without accounts', async () => {
    const server = memoryAccount();
    server.state.googleClient = false;
    const a = await computer(server, 1);
    const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });
    expect(await a.handlers['account:google-available'](undefined)).toBe(false);
    await expect(
      a.handlers['account:connect-google']({ profileId: lucas.id }),
    ).rejects.toMatchObject({ code: 'account.google_unavailable' });

    const off = memoryAccount(false);
    const b = await computer(off, 2);
    expect(await b.handlers['account:google-available'](undefined)).toBe(false);
    await expect(b.handlers['account:list-remote-google'](undefined)).rejects.toMatchObject({
      code: 'account.unavailable',
    });
    expect(off.state.googleRounds).toBe(0);
  });
});

describe('downloading with Google (BACKEND.md §7.2)', () => {
  async function accountWithProfile(server: Server) {
    const a = await computer(server, 1);
    const lucas = await a.handlers['profiles:create']({ name: 'Lucas', ...person });
    await a.handlers['account:connect-google']({ profileId: lucas.id });
    await a.sync.whenIdle();
    return lucas.id;
  }

  it('lists and downloads with one Google sign-in', async () => {
    const server = memoryAccount();
    const profileId = await accountWithProfile(server);
    server.state.googleRounds = 0;

    const b = await computer(server, 2);
    expect(await b.handlers['account:list-remote-google'](undefined)).toEqual([
      { profileId, name: 'Lucas' },
    ]);
    await b.handlers['account:download-google']({ profileId });
    expect(server.state.googleRounds).toBe(1);
    expect((await b.handlers['profiles:list'](undefined)).map((p) => p.name)).toEqual(['Lucas']);
    expect(b.saved.get(profileId)).toMatch(/^ana@example\.com\|/);
  });

  it('signs in again after 10 minutes and ends the session it held', async () => {
    const server = memoryAccount();
    const profileId = await accountWithProfile(server);
    server.state.googleRounds = 0;
    const { clock, advanceMinutes } = movingClock();

    const b = await computer(server, 2, clock);
    await b.handlers['account:list-remote-google'](undefined);
    const sessions = server.state.sessions.size;
    advanceMinutes(11);
    await b.handlers['account:download-google']({ profileId });
    expect(server.state.googleRounds).toBe(2);
    // The held session ended; the new one stays for the profile.
    expect(server.state.sessions.size).toBe(sessions);
  });

  it('ends the older held session when listing again', async () => {
    const server = memoryAccount();
    await accountWithProfile(server);
    const b = await computer(server, 2);
    await b.handlers['account:list-remote-google'](undefined);
    const sessions = server.state.sessions.size;
    await b.handlers['account:list-remote-google'](undefined);
    expect(server.state.sessions.size).toBe(sessions);
  });
});

describe('Google sign-in over HTTP (BACKEND.md §6)', () => {
  const BASE = 'http://127.0.0.1:3000';

  function fakeFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
    const requests: { url: string; init: RequestInit }[] = [];
    const fetch: HttpFetch = (url, init) => {
      requests.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
    };
    return { fetch, requests };
  }

  it('sends the ID token and its nonce and returns the session token', async () => {
    const ok = fakeFetch(200, { token: 'raw' }, { 'set-auth-token': 'tok.sig' });
    expect(await new HttpAccountApi(BASE, ok.fetch).signInWithGoogle('id.token', 'n1')).toBe(
      'tok.sig',
    );
    expect(ok.requests[0]?.url).toBe(`${BASE}/v1/auth/sign-in/social`);
    expect(JSON.parse(String(ok.requests[0]?.init.body))).toEqual({
      provider: 'google',
      idToken: { token: 'id.token', nonce: 'n1' },
    });
  });

  it.each([
    [401, { code: 'INVALID_TOKEN' }, 'account.google_failed'],
    [401, { code: 'OAUTH_LINK_ERROR' }, 'account.google_link_refused'],
    [403, { code: 'SIGNUP_NOT_ALLOWED' }, 'account.signup_not_allowed'],
    [429, {}, 'account.rate_limited'],
  ])('maps %i %o to %s', async (status, body, code) => {
    const api = new HttpAccountApi(BASE, fakeFetch(status, body).fetch);
    await expect(api.signInWithGoogle('id.token', 'n1')).rejects.toMatchObject({ code });
  });
});

describe('Google in the system browser (RFC 8252)', () => {
  const client = { clientId: 'evully-test.apps.googleusercontent.com', clientSecret: 'desktop' };

  /** Plays the browser: opens the authorize URL and comes back as Google would. */
  function browser(answer: (authorize: URL) => Record<string, string>) {
    const opened: URL[] = [];
    const openExternal = async (url: string) => {
      const authorize = new URL(url);
      opened.push(authorize);
      const back = new URL(authorize.searchParams.get('redirect_uri') ?? '');
      await fetch(new URL('/favicon.ico', back));
      back.search = new URLSearchParams(answer(authorize)).toString();
      await fetch(back);
    };
    return { opened, openExternal };
  }

  function tokenEndpoint(idToken = 'google.id.token', status = 200) {
    const bodies: URLSearchParams[] = [];
    const fetch: HttpFetch = (_url, init) => {
      bodies.push(new URLSearchParams(String(init.body)));
      return Promise.resolve(new Response(JSON.stringify({ id_token: idToken }), { status }));
    };
    return { fetch, bodies };
  }

  it('comes back to 127.0.0.1 with PKCE, state and nonce, and exchanges the code', async () => {
    const page = browser((authorize) => ({
      state: authorize.searchParams.get('state') ?? '',
      code: 'the-code',
    }));
    const token = tokenEndpoint();
    const google = new LoopbackGoogleSignIn(client, page.openExternal, token.fetch);

    const result = await google.signIn();
    const authorize = page.opened[0];
    expect(authorize?.origin + (authorize?.pathname ?? '')).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(authorize?.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(authorize?.searchParams.get('code_challenge_method')).toBe('S256');
    expect(result).toEqual({
      idToken: 'google.id.token',
      nonce: authorize?.searchParams.get('nonce'),
    });
    const sent = token.bodies[0];
    expect(sent?.get('code')).toBe('the-code');
    expect(sent?.get('code_verifier')).toMatch(/^[\w-]{43}$/);
    expect(sent?.get('redirect_uri')).toBe(authorize?.searchParams.get('redirect_uri'));
  });

  it.each([
    ['another state', () => ({ state: 'forged', code: 'x' }), 'account.google_failed'],
    [
      'the user declining',
      (a: URL) => ({ state: a.searchParams.get('state') ?? '', error: 'access_denied' }),
      'account.google_cancelled',
    ],
  ])('refuses %s', async (_case, answer, code) => {
    const token = tokenEndpoint();
    const google = new LoopbackGoogleSignIn(client, browser(answer).openExternal, token.fetch);
    await expect(google.signIn()).rejects.toMatchObject({ code });
    expect(token.bodies).toHaveLength(0);
  });

  it('gives up when the browser never comes back, and when Google refuses the code', async () => {
    const waiting = new LoopbackGoogleSignIn(
      client,
      async () => undefined,
      tokenEndpoint().fetch,
      50,
    );
    await expect(waiting.signIn()).rejects.toMatchObject({ code: 'account.google_timeout' });

    const page = browser((a) => ({ state: a.searchParams.get('state') ?? '', code: 'old' }));
    const refused = new LoopbackGoogleSignIn(
      client,
      page.openExternal,
      tokenEndpoint('', 400).fetch,
    );
    await expect(refused.signIn()).rejects.toMatchObject({ code: 'account.google_failed' });
  });

  it('is off without a client', async () => {
    const google = new LoopbackGoogleSignIn(null, async () => undefined, tokenEndpoint().fetch);
    expect(google.available()).toBe(false);
    await expect(google.signIn()).rejects.toMatchObject({ code: 'account.google_unavailable' });
  });
});
