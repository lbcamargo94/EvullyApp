import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { healthReadySchema, problemDetailsSchema } from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CheckReadiness } from '../src/modules/health/application/check-readiness';
import type { ApiConfig } from '../src/common/config';
import { createApp } from '../src/create-app';
import { createDatabase } from '../src/database/connection';
import { migrateToLatest } from '../src/database/migrator';

const configFor = (databaseUrl: string): ApiConfig => ({
  NODE_ENV: 'test',
  API_HOST: '127.0.0.1',
  API_PORT: 3000,
  DATABASE_URL: databaseUrl,
});

async function started(databaseUrl: string): Promise<NestFastifyApplication> {
  const app = await createApp(configFor(databaseUrl));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('CheckReadiness', () => {
  it('is unavailable while the database does not answer', async () => {
    const readiness = new CheckReadiness({ ping: () => Promise.resolve(false) });
    expect(await readiness.execute()).toEqual({
      status: 'unavailable',
      checks: { database: 'unavailable' },
    });
  });
});

describe('API with PostgreSQL', () => {
  let container: StartedPostgreSqlContainer;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:17-alpine').start();
    app = await started(container.getConnectionUri());
  });

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('answers liveness and readiness', async () => {
    const live = await app.inject({ method: 'GET', url: '/health/live' });
    expect(live.statusCode).toBe(200);
    expect(live.json()).toEqual({ status: 'ok' });

    const ready = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(ready.statusCode).toBe(200);
    expect(healthReadySchema.parse(ready.json())).toEqual({
      status: 'ok',
      checks: { database: 'ok' },
    });
  });

  it('sends the security headers', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['strict-transport-security']).toBeDefined();
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('answers unknown routes with ProblemDetails', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/nothing-here' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(problemDetailsSchema.parse(response.json())).toMatchObject({
      status: 404,
      code: 'http.404',
    });
  });

  it('migrates an empty database and runs again without changes', async () => {
    const db = createDatabase(container.getConnectionUri());
    try {
      expect(await migrateToLatest(db)).toEqual([]);
      expect(await migrateToLatest(db)).toEqual([]);
      const tables = await sql<{ name: string }>`
        select table_name as name from information_schema.tables
        where table_name = 'kysely_migration'`.execute(db);
      expect(tables.rows).toEqual([{ name: 'kysely_migration' }]);
    } finally {
      await db.destroy();
    }
  });
});

describe('API without a database', () => {
  it('is not ready and says so with 503', async () => {
    // Nothing listens on port 1; the probe fails fast and the URL is never echoed.
    const app = await started('postgres://evully:s3cr3t@127.0.0.1:1/evully');
    try {
      const response = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({
        status: 'unavailable',
        checks: { database: 'unavailable' },
      });
      expect(response.body).not.toContain('s3cr3t');
    } finally {
      await app.close();
    }
  });
});
