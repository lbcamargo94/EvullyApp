import { ACCOUNT_ATTEMPT_MAX } from '@evully/domain';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/database/connection';
import { FakeEmail, startApp } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

// Attempts per account on top of the per-IP limits, and the client IP behind
// the reverse proxy (SECURITY.md §4.2, BACKEND.md §12).

const PASSWORD = 'correct horse battery';

let database: TestDatabase;
let app: NestFastifyApplication;
const email = new FakeEmail();

beforeAll(async () => {
  database = await startDatabase();
  // The connection comes from 127.0.0.1, as from Nginx on the same host.
  app = await startApp(database.url, email, undefined, undefined, { TRUST_PROXY: ['127.0.0.1'] });
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
});

const signIn = (address: string, clientIp: string) =>
  app.inject({
    method: 'POST',
    url: '/v1/auth/sign-in/email',
    payload: { email: address, password: 'wrong password!' },
    headers: { 'x-forwarded-for': clientIp },
  });

describe('attempts per account', () => {
  it('refuses an account tried from many IPs, without blocking another account', async () => {
    for (let i = 0; i < ACCOUNT_ATTEMPT_MAX; i++) {
      const response = await signIn('ana@example.com', `198.51.100.${i + 1}`);
      expect(response.statusCode).not.toBe(429);
    }
    const blocked = await signIn('ANA@example.com ', '198.51.100.200');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBe('900');
    expect((await signIn('bia@example.com', '198.51.100.201')).statusCode).not.toBe(429);
  });

  it('never stores the e-mail in the attempt key', async () => {
    const db = createDatabase(database.url);
    try {
      const keys = await sql<{ key: string }>`select key from rate_limits`.execute(db);
      expect(keys.rows.length).toBeGreaterThan(0);
      for (const { key } of keys.rows) expect(key).not.toContain('@');
    } finally {
      await db.destroy();
    }
  });
});

describe('client IP behind the proxy', () => {
  it('takes the address Nginx forwards from a trusted proxy', async () => {
    const address = 'carla@example.com';
    await app.inject({
      method: 'POST',
      url: '/v1/auth/sign-up/email',
      payload: { email: address, password: PASSWORD, name: 'Carla' },
      headers: { 'x-forwarded-for': '203.0.113.5' },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/auth/email-otp/verify-email',
      payload: { email: address, otp: email.lastCode(address) },
      headers: { 'x-forwarded-for': '203.0.113.5' },
    });
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/sign-in/email',
      payload: { email: address, password: PASSWORD },
      headers: { 'x-forwarded-for': '203.0.113.7' },
    });
    expect(response.statusCode).toBe(200);
    const db = createDatabase(database.url);
    try {
      const rows = await sql<{ ip_address: string }>`
        select s.ip_address from sessions s join users u on u.id = s.user_id
        where u.email = ${address}`.execute(db);
      expect(rows.rows.map((r) => r.ip_address)).toEqual(['203.0.113.7']);
    } finally {
      await db.destroy();
    }
  });
});
