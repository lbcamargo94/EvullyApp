import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/common/config';

const valid = { DATABASE_URL: 'postgres://evully:pass@127.0.0.1:5432/evully' };

describe('loadConfig', () => {
  it('applies the local defaults', () => {
    expect(loadConfig(valid)).toEqual({
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: 3000,
      DATABASE_URL: valid.DATABASE_URL,
    });
  });

  it('refuses to start without a database URL', () => {
    expect(() => loadConfig({})).toThrow(new ConfigError(['DATABASE_URL']));
  });

  it('names the invalid variables but never their values', () => {
    const env = { DATABASE_URL: 'mysql://user:s3cr3t@host/db', API_PORT: '70000' };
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
