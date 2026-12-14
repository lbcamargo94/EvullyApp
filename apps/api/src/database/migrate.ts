import { loadConfig } from '../common/config';
import { createDatabase } from './connection';
import { migrateToLatest } from './migrator';

// `npm run migrate -w @evully/api`: a deploy step (BACKEND.md §12).
const config = loadConfig(process.env);
const db = createDatabase(config.DATABASE_URL);
try {
  const applied = await migrateToLatest(db);
  console.info(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} finally {
  await db.destroy();
}
