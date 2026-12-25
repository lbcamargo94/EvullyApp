import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/common/config';
import { redactEmails } from '../src/modules/auth/adapters/better-auth';

const valid = {
  API_PUBLIC_URL: 'http://127.0.0.1:3000',
  DATABASE_URL: 'postgres://evully:pass@127.0.0.1:5432/evully',
  AUTH_SECRET: 'a-local-secret-with-at-least-32-chars',
  SMTP_URL: 'smtp://127.0.0.1:1025',
  MAIL_FROM: 'Evully <no-reply@example.com>',
};

describe('loadConfig', () => {
  it('applies the local defaults', () => {
    expect(loadConfig(valid)).toEqual({
      ...valid,
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: 3000,
      SIGNUP_ALLOWLIST: [],
      TRUST_PROXY: [],
      JOBS_ENABLED: true,
    });
  });

  it('reads the trusted proxies as a list', () => {
    expect(loadConfig({ ...valid, TRUST_PROXY: '127.0.0.1, 172.30.0.1' }).TRUST_PROXY).toEqual([
      '127.0.0.1',
      '172.30.0.1',
    ]);
  });

  it('turns the background jobs off with JOBS_ENABLED=false', () => {
    expect(loadConfig({ ...valid, JOBS_ENABLED: 'false' }).JOBS_ENABLED).toBe(false);
    expect(() => loadConfig({ ...valid, JOBS_ENABLED: 'maybe' })).toThrow(
      new ConfigError(['JOBS_ENABLED']),
    );
  });

  it('reads the sign-up allowlist as a trimmed list', () => {
    const config = loadConfig({
      ...valid,
      SIGNUP_ALLOWLIST: ' ana@example.com, ,bia@example.com ',
    });
    expect(config.SIGNUP_ALLOWLIST).toEqual(['ana@example.com', 'bia@example.com']);
  });

  it('reads the Google client id, empty meaning off, and refuses any other value', () => {
    const clientId = '123-abc.apps.googleusercontent.com';
    expect(loadConfig({ ...valid, GOOGLE_CLIENT_ID: clientId }).GOOGLE_CLIENT_ID).toBe(clientId);
    expect(loadConfig({ ...valid, GOOGLE_CLIENT_ID: '' }).GOOGLE_CLIENT_ID).toBeUndefined();
    expect(() => loadConfig({ ...valid, GOOGLE_CLIENT_ID: 'not-a-client' })).toThrow(
      new ConfigError(['GOOGLE_CLIENT_ID']),
    );
  });

  it('refuses to start without a database URL', () => {
    expect(() => loadConfig({ ...valid, DATABASE_URL: undefined })).toThrow(
      new ConfigError(['DATABASE_URL']),
    );
  });

  it('refuses a short auth secret without showing it', () => {
    expect(() => loadConfig({ ...valid, AUTH_SECRET: 'short-s3cr3t' })).toThrow(
      new ConfigError(['AUTH_SECRET']),
    );
  });

  it('names the invalid variables but never their values', () => {
    const env = { ...valid, DATABASE_URL: 'mysql://user:s3cr3t@host/db', API_PORT: '70000' };
    try {
      loadConfig(env);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).variables).toEqual(['API_PORT', 'DATABASE_URL']);
      expect((error as Error).message).not.toContain('s3cr3t');
      expect((error as Error).message).not.toContain('70000');
    }
  });
});

describe('redactEmails', () => {
  it('removes e-mail addresses from auth log messages', () => {
    expect(redactEmails('Sign-up attempt for existing email: ana@example.com')).toBe(
      'Sign-up attempt for existing email: [e-mail]',
    );
  });
});
