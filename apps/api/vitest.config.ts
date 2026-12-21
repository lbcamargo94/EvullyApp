import { defineConfig } from 'vitest/config';

// Integration tests start a real PostgreSQL with Testcontainers (Docker), or use the
// shared server in TEST_DATABASE_URL, one file at a time (tests/support/database.ts).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
    fileParallelism: !process.env.TEST_DATABASE_URL,
    testTimeout: 30_000,
    // The first run pulls the PostgreSQL image.
    hookTimeout: 180_000,
  },
});
