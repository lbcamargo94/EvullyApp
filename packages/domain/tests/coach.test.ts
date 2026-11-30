import { describe, expect, it } from 'vitest';
import { openAiChatModels, usageTotals } from '../src';

describe('coach models (README §21.5)', () => {
  it('keeps only chat models, without dated snapshots, sorted', () => {
    expect(
      openAiChatModels([
        'gpt-5.5',
        'gpt-5.5-2026-03-01',
        'gpt-4o-audio-preview',
        'gpt-realtime',
        'gpt-image-1',
        'text-embedding-3-small',
        'omni-moderation-latest',
        'whisper-1',
        'dall-e-3',
        'o3',
        'gpt-5-mini',
        'gpt-10',
        'gpt-5.5',
        'davinci-002',
      ]),
    ).toEqual(['gpt-5-mini', 'gpt-5.5', 'gpt-10', 'o3']);
    expect(openAiChatModels([])).toEqual([]);
  });
});

describe('coach usage (README §21.4)', () => {
  const call = (createdAt: string, ok = true, input: number | null = 10, output = 5) => ({
    createdAt,
    ok,
    inputTokens: input,
    outputTokens: output,
  });

  it('sums the calls of a period, counting missing tokens as zero', () => {
    const calls = [
      call('2026-10-31T23:59:59.000Z'),
      call('2026-11-01T00:00:00.000Z'),
      call('2026-11-15T10:00:00.000Z', false, null, 0),
      call('2026-11-30T12:00:00.000Z', true, 100, 50),
      call('2026-12-01T00:00:00.000Z'),
    ];
    expect(usageTotals(calls, '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')).toEqual({
      calls: 3,
      failed: 1,
      inputTokens: 110,
      outputTokens: 55,
    });
    expect(usageTotals([], 'a', 'b')).toEqual({
      calls: 0,
      failed: 0,
      inputTokens: 0,
      outputTokens: 0,
    });
  });
});
