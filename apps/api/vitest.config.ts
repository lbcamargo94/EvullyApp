import { defineConfig } from 'vitest/config';

// Integration tests start a real PostgreSQL with Testcontainers (Docker).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
    testTimeout: 30_000,
    // The first run pulls the PostgreSQL image.
    hookTimeout: 180_000,
  },
});
