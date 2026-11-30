/**
 * Evully Coach AI (README §21): rules that do not depend on the provider's
 * SDK or on the network. The Coach never computes the numbers it explains;
 * these helpers only describe the calls themselves.
 */

/** Model ids that are not text chat models (audio, images, embeddings, moderation...). */
const NOT_CHAT =
  /(audio|realtime|tts|transcribe|whisper|image|dall-e|embedding|moderation|search|instruct|codex|computer)/;

/**
 * The OpenAI models the Coach offers, from the ids the key can list: only
 * `gpt-*` and the `o<n>` reasoning family, without dated snapshots
 * (`-2025-04-14`) so the list stays short. Sorted, no duplicates.
 */
export function openAiChatModels(ids: readonly string[]): string[] {
  const chat = ids.filter(
    (id) => /^(gpt-|o\d)/.test(id) && !NOT_CHAT.test(id) && !/-\d{4}-\d{2}-\d{2}$/.test(id),
  );
  return [...new Set(chat)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

export interface CoachUsageCall {
  /** ISO instant of the call. */
  createdAt: string;
  ok: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface CoachUsageTotals {
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Calls whose instant falls in [`fromIso`, `toIso`), summed. Tokens the
 * provider did not report count as zero.
 */
export function usageTotals(
  calls: readonly CoachUsageCall[],
  fromIso: string,
  toIso: string,
): CoachUsageTotals {
  const inRange = calls.filter((c) => c.createdAt >= fromIso && c.createdAt < toIso);
  return {
    calls: inRange.length,
    failed: inRange.filter((c) => !c.ok).length,
    inputTokens: inRange.reduce((sum, c) => sum + (c.inputTokens ?? 0), 0),
    outputTokens: inRange.reduce((sum, c) => sum + (c.outputTokens ?? 0), 0),
  };
}
