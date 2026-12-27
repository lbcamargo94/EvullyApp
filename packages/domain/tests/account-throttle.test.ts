import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ATTEMPT_MAX,
  ACCOUNT_ATTEMPT_WINDOW_SECONDS,
  isAccountThrottled,
  nextAttemptCount,
} from '../src';

const NOW = 1_800_000_000_000;

describe('account throttle', () => {
  it('starts a window on the first attempt', () => {
    expect(nextAttemptCount(null, NOW)).toBe(1);
  });

  it('counts attempts inside the window', () => {
    expect(nextAttemptCount({ count: 3, lastRequest: NOW - 1000 }, NOW)).toBe(4);
  });

  it('starts over once the window has passed', () => {
    const old = NOW - ACCOUNT_ATTEMPT_WINDOW_SECONDS * 1000;
    expect(nextAttemptCount({ count: 50, lastRequest: old }, NOW)).toBe(1);
  });

  it('refuses only past the maximum', () => {
    expect(isAccountThrottled(ACCOUNT_ATTEMPT_MAX)).toBe(false);
    expect(isAccountThrottled(ACCOUNT_ATTEMPT_MAX + 1)).toBe(true);
  });
});
