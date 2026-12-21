import { describe, expect, it } from 'vitest';
import { defaultHouseholdName, isSignupAllowed, normalizeEmail } from '../src';

describe('accounts', () => {
  it('normalizes e-mails for comparison', () => {
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com');
  });

  it('lets only listed e-mails sign up', () => {
    const allowlist = ['ana@example.com', ' Bia@Example.com'];
    expect(isSignupAllowed('ANA@example.com', allowlist)).toBe(true);
    expect(isSignupAllowed('bia@example.com ', allowlist)).toBe(true);
    expect(isSignupAllowed('carla@example.com', allowlist)).toBe(false);
    expect(isSignupAllowed('', [''])).toBe(false);
    expect(isSignupAllowed('ana@example.com', [])).toBe(false);
  });

  it('names the first household after the first name', () => {
    expect(defaultHouseholdName('  Ana Souza ')).toBe('Casa de Ana');
    expect(defaultHouseholdName('   ')).toBe('Minha casa');
    expect(defaultHouseholdName('A'.repeat(80))).toHaveLength(60);
  });
});
