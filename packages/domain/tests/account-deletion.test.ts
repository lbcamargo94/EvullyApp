import { describe, expect, it } from 'vitest';
import {
  accountDeletionDueAt,
  assertDeletionCodeUsable,
  canResendDeletionCode,
  deletionCodeExpiresAt,
} from '../src';

const NOW = '2027-01-10T12:00:00.000Z';

describe('account deletion', () => {
  it('is due 30 days after the request', () => {
    expect(accountDeletionDueAt(NOW)).toBe('2027-02-09T12:00:00.000Z');
  });

  it('gives the code 10 minutes', () => {
    expect(deletionCodeExpiresAt(NOW)).toBe('2027-01-10T12:10:00.000Z');
  });

  it('sends a new code once a minute', () => {
    expect(canResendDeletionCode(null, NOW)).toBe(true);
    expect(canResendDeletionCode('2027-01-10T11:59:01.000Z', NOW)).toBe(false);
    expect(canResendDeletionCode('2027-01-10T11:59:00.000Z', NOW)).toBe(true);
  });

  it('accepts a sent code before it expires and while attempts remain', () => {
    expect(() =>
      assertDeletionCodeUsable({ expiresAt: '2027-01-10T12:00:01.000Z', attempts: 4 }, NOW),
    ).not.toThrow();
  });

  it.each([
    ['none sent', null],
    ['expired', { expiresAt: NOW, attempts: 0 }],
    ['out of attempts', { expiresAt: '2027-01-10T12:05:00.000Z', attempts: 5 }],
  ])('refuses a code: %s', (_case, code) => {
    expect(() => assertDeletionCodeUsable(code, NOW)).toThrow(
      expect.objectContaining({ code: 'account.deletion_code_invalid' }),
    );
  });
});
