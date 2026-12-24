import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ValidationError } from '@evully/domain';
import { z } from 'zod';
import type { GoogleSignIn } from '../ports/account-ports';
import type { HttpFetch } from './http-account-api';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const WAIT_MS = 5 * 60_000;

/** Pages the browser shows when it comes back; no data, only where to go. */
const PAGE_DONE = 'Pronto. Pode fechar esta aba e voltar ao Evully.';
const PAGE_FAILED = 'Não foi possível entrar com o Google. Volte ao Evully e tente de novo.';

const tokenResponseSchema = z.object({ id_token: z.string().min(1) }).loose();

export interface GoogleClient {
  clientId: string;
  /** Google's "Desktop app" secret, which Google does not treat as confidential. */
  clientSecret: string;
}

function base64url(bytes: Buffer): string {
  return bytes.toString('base64url');
}

function failure(code: string): ValidationError {
  return new ValidationError(code, 'Google sign-in did not finish');
}

function answer(response: ServerResponse, ok: boolean): void {
  response.writeHead(ok ? 200 : 400, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Evully</title><p>${ok ? PAGE_DONE : PAGE_FAILED}</p></html>`,
  );
}

/** The code of Google's redirect, checking `state`; null for other requests (favicon). */
function codeOf(request: IncomingMessage, state: string): string | null {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  if (url.pathname !== '/') return null;
  if (url.searchParams.get('state') !== state) throw failure('account.google_failed');
  if (url.searchParams.get('error') === 'access_denied') throw failure('account.google_cancelled');
  const code = url.searchParams.get('code');
  if (!code) throw failure('account.google_failed');
  return code;
}

/**
 * Google sign-in for an installed app (RFC 8252, BACKEND.md §6): Google opens
 * in the system browser, which comes back to a one-time server on
 * `127.0.0.1`; PKCE, `state` and a `nonce` bind the answer to this attempt.
 * The code is exchanged here for the ID token, which goes to the API; nothing
 * of Google's answer is kept or logged.
 */
export class LoopbackGoogleSignIn implements GoogleSignIn {
  constructor(
    private readonly client: GoogleClient | null,
    private readonly openExternal: (url: string) => Promise<void>,
    private readonly fetch: HttpFetch,
    private readonly waitMs = WAIT_MS,
  ) {}

  available(): boolean {
    return this.client !== null;
  }

  async signIn(): Promise<{ idToken: string; nonce: string }> {
    const client = this.client;
    if (!client) throw failure('account.google_unavailable');
    const state = base64url(randomBytes(24));
    const nonce = base64url(randomBytes(24));
    const verifier = base64url(randomBytes(32));
    const server = createServer();
    const done = new AbortController();
    try {
      const redirectUri = await listen(server);
      const code = this.waitForCode(server, state, done.signal);
      // Awaited below; a failure before that (browser not opened) must not go unhandled.
      code.catch(() => undefined);
      await this.openExternal(authorizeUrl(client, redirectUri, state, nonce, verifier));
      const idToken = await this.exchange(client, await code, verifier, redirectUri);
      return { idToken, nonce };
    } finally {
      done.abort();
      server.close();
      server.closeAllConnections();
    }
  }

  private waitForCode(server: Server, state: string, done: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(failure('account.google_timeout')), this.waitMs);
      done.addEventListener('abort', () => clearTimeout(timer));
      server.on('request', (request: IncomingMessage, response: ServerResponse) => {
        try {
          const code = codeOf(request, state);
          if (code === null) {
            response.writeHead(404).end();
            return;
          }
          answer(response, true);
          clearTimeout(timer);
          resolve(code);
        } catch (error) {
          answer(response, false);
          clearTimeout(timer);
          reject(error instanceof Error ? error : failure('account.google_failed'));
        }
      });
    });
  }

  private async exchange(
    client: GoogleClient,
    code: string,
    verifier: string,
    redirectUri: string,
  ): Promise<string> {
    const body = new URLSearchParams({
      code,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    });
    let response: Response;
    try {
      response = await this.fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw failure('account.unreachable');
    }
    const parsed = tokenResponseSchema.safeParse(await response.json().catch(() => null));
    if (!response.ok || !parsed.success) throw failure('account.google_failed');
    return parsed.data.id_token;
  }
}

function listen(server: Server): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once('error', () => reject(failure('account.google_failed')));
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve(`http://127.0.0.1:${port}/`);
    });
  });
}

function authorizeUrl(
  client: GoogleClient,
  redirectUri: string,
  state: string,
  nonce: string,
  verifier: string,
): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: base64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
    state,
    nonce,
    prompt: 'select_account',
  }).toString();
  return url.toString();
}
