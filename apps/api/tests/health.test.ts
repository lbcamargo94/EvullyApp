import { healthReadySchema, problemDetailsSchema } from '@evully/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app';
import { createDatabase } from '../src/database/connection';
import { migrateToLatest } from '../src/database/migrator';
import { CheckReadiness } from '../src/modules/health/application/check-readiness';
import { startApp, testConfig } from './support/app';
import { startDatabase, type TestDatabase } from './support/database';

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
  let database: TestDatabase;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    database = await startDatabase();
    app = await startApp(database.url);
  });

  afterAll(async () => {
    await app?.close();
    await database?.stop();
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

  it('sends the security headers and the rate limit', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['strict-transport-security']).toBeDefined();
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-ratelimit-limit']).toBe('300');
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

  it('migrates once and then has nothing to apply', async () => {
    const db = createDatabase(database.url);
    try {
      expect(await migrateToLatest(db)).toEqual([]);
      const tables = await sql<{ name: string }>`
        select table_name as name from information_schema.tables
        where table_schema = 'public' order by table_name`.execute(db);
      expect(tables.rows.map((row) => row.name)).toEqual([
        'account_deletion_codes',
        'auth_accounts',
        'body_measurement_values',
        'body_measurements',
        'body_weight_tags',
        'body_weights',
        'cardio_sessions',
        'cardio_targets',
        'consent_records',
        'devices',
        'exercise_performances',
        'exercise_sets',
        'exercises',
        'food_logs',
        'habit_definitions',
        'habit_logs',
        'household_members',
        'households',
        'kysely_migration',
        'kysely_migration_lock',
        'meal_template_items',
        'meal_templates',
        'nutrition_targets',
        'profile_details',
        'profile_exercise_settings',
        'profile_measurement_types',
        'profile_questionnaires',
        'profiles',
        'projects',
        'rate_limits',
        'sessions',
        'sleep_logs',
        'sleep_targets',
        'sync_conflicts',
        'sync_receipts',
        'tags',
        'tracking_configs',
        'users',
        'verifications',
        'water_logs',
        'workout_days',
        'workout_plan_exercises',
        'workout_plans',
        'workout_sessions',
      ]);
    } finally {
      await db.destroy();
    }
  });
});

describe('API without a database', () => {
  it('is not ready and says so with 503', async () => {
    // Nothing listens on port 1; the probe fails fast and the URL is never echoed.
    const app = await createApp(testConfig('postgres://evully:s3cr3t@127.0.0.1:1/evully'));
    await app.init();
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
