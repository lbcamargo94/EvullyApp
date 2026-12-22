import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './schema';

const DATE_OID = 1082;

/** A `date` column stays the `YYYY-MM-DD` text it is; pg would turn it into a local-midnight Date. */
function typeParser(oid: number, format?: string): unknown {
  if (oid === DATE_OID) return (value: string) => value;
  return format === undefined
    ? pg.types.getTypeParser(oid)
    : pg.types.getTypeParser(oid, format as 'text');
}

/** Opens the PostgreSQL pool. Connection errors never include the URL. */
export function createDatabase(databaseUrl: string): Kysely<Database> {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5_000,
    types: { getTypeParser: typeParser as typeof pg.types.getTypeParser },
  });
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
