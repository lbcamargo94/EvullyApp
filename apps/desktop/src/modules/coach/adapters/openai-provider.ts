import { z } from 'zod';
import type { AIProvider, CoachConnectionCheck } from '../ports/coach-ports';

/** The only host the Coach talks to in V1.6 (SECURITY.md §2.1). */
export const OPENAI_API = 'https://api.openai.com/v1';
const TIMEOUT_MS = 15_000;

const modelListSchema = z.object({
  data: z.array(z.object({ id: z.string() })).max(2000),
});

/** `fetch` from main (Electron `net.fetch`); tests pass a fake. */
export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

function errorOf(status: number): Exclude<CoachConnectionCheck, { ok: true }>['error'] {
  if (status === 401) return 'invalid_key';
  if (status === 403 || status === 404) return 'no_access';
  if (status === 429) return 'rate_limited';
  return 'provider_error';
}

/**
 * OpenAI through its HTTP API, without the SDK (README §21.3). The key goes
 * only in the `Authorization` header and is never logged or returned.
 */
export class OpenAIProvider implements AIProvider {
  readonly id = 'openai' as const;

  constructor(private readonly fetch: HttpFetch) {}

  async checkKey(apiKey: string): Promise<CoachConnectionCheck> {
    let response: Response;
    try {
      response = await this.fetch(`${OPENAI_API}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { ok: false, error: 'network' };
    }
    if (!response.ok) return { ok: false, error: errorOf(response.status) };
    const body = modelListSchema.safeParse(await response.json().catch(() => null));
    if (!body.success) return { ok: false, error: 'provider_error' };
    return { ok: true, modelIds: body.data.data.map((m) => m.id) };
  }
}
