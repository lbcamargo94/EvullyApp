import { describe, expect, it } from 'vitest';
import { assertCurrentLegalVersion, isConsentPending, LEGAL_VERSION } from '../src';

describe('consent', () => {
  it('is pending until the version in force is accepted', () => {
    expect(isConsentPending(null)).toBe(true);
    expect(isConsentPending('2000-01-01')).toBe(true);
    expect(isConsentPending(LEGAL_VERSION)).toBe(false);
  });

  it('accepts only the version in force', () => {
    expect(() => assertCurrentLegalVersion(LEGAL_VERSION)).not.toThrow();
    expect(() => assertCurrentLegalVersion('2000-01-01')).toThrow(
      expect.objectContaining({ code: 'account.consent_outdated' }),
    );
  });
});
