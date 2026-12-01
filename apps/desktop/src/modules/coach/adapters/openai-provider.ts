import { z } from 'zod';
import type {
  AIProvider,
  CoachChatRequest,
  CoachChatResult,
  CoachConnectionCheck,
} from '../ports/coach-ports';

/** The only host the Coach talks to in V1.6 (SECURITY.md §2.1). */
export const OPENAI_API = 'https://api.openai.com/v1';
const TIMEOUT_MS = 15_000;
/** An answer can take longer than a model list. */
const CHAT_TIMEOUT_MS = 90_000;
const MAX_OUTPUT_TOKENS = 1500;

const modelListSchema = z.object({
  data: z.array(z.object({ id: z.string() })).max(2000),
});

/** The parts of a Responses API answer the Coach reads. */
const responseSchema = z.object({
  output: z
    .array(
      z.object({
        type: z.string(),
        content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
      }),
    )
    .max(100),
  usage: z
    .object({
      input_tokens: z.number().int().nonnegative(),
      output_tokens: z.number().int().nonnegative(),
    })
    .nullish(),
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

  /**
   * One answer through the Responses API. `store: false` asks OpenAI not to
   * keep the conversation; the history goes with each call instead.
   */
  async chat(request: CoachChatRequest): Promise<CoachChatResult> {
    let response: Response;
    try {
      response = await this.fetch(`${OPENAI_API}/responses`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${request.apiKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          instructions: request.instructions,
          input: request.messages,
          store: false,
          max_output_tokens: MAX_OUTPUT_TOKENS,
          ...(request.format
            ? { text: { format: { type: 'json_schema', strict: true, ...request.format } } }
            : {}),
        }),
        signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
      });
    } catch {
      return { ok: false, error: 'network' };
    }
    if (!response.ok) return { ok: false, error: errorOf(response.status) };
    const body = responseSchema.safeParse(await response.json().catch(() => null));
    if (!body.success) return { ok: false, error: 'provider_error' };
    const text = body.data.output
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === 'output_text')
      .map((part) => part.text ?? '')
      .join('')
      .trim();
    if (!text) return { ok: false, error: 'provider_error' };
    return {
      ok: true,
      text,
      inputTokens: body.data.usage?.input_tokens ?? null,
      outputTokens: body.data.usage?.output_tokens ?? null,
    };
  }
}
