import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiConfig } from './common/config';
import { API_CONFIG } from './common/tokens';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './modules/health/health.module';

@Module({})
export class AppModule {
  static forRoot(config: ApiConfig): DynamicModule {
    return {
      module: AppModule,
      global: true,
      providers: [{ provide: API_CONFIG, useValue: config }],
      exports: [API_CONFIG],
      imports: [DatabaseModule, HealthModule],
    };
  }
}
