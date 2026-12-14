import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { ApiConfig } from '../common/config';
import { API_CONFIG } from '../common/tokens';
import { createDatabase } from './connection';
import type { Database } from './schema';

/** Injection token of the shared `Kysely<Database>`. */
export const DATABASE = Symbol('Database');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      useFactory: (config: ApiConfig) => createDatabase(config.DATABASE_URL),
      inject: [API_CONFIG],
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Kysely<Database>) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
