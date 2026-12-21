import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { createDatabase } from '../../src/database/connection';

export interface TestDatabase {
  url: string;
  stop(): Promise<void>;
}

/**
 * A clean PostgreSQL for one test file: a Testcontainers container, or the
 * server in `TEST_DATABASE_URL` (reset first) when Docker is unavailable.
 * With `TEST_DATABASE_URL`, vitest.config.ts runs the files one at a time.
 */
export async function startDatabase(): Promise<TestDatabase> {
  const external = process.env.TEST_DATABASE_URL;
  if (external) {
    const db = createDatabase(external);
    try {
      await sql`drop schema if exists public cascade`.execute(db);
      await sql`create schema public`.execute(db);
    } finally {
      await db.destroy();
    }
    return { url: external, stop: () => Promise.resolve() };
  }
  const container = await new PostgreSqlContainer('postgres:17-alpine').start();
  return {
    url: container.getConnectionUri(),
    stop: async () => {
      await container.stop();
    },
  };
}
