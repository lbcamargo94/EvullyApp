import { Module, type DynamicModule } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import type { ApiConfig } from './common/config';
import { API_CONFIG } from './common/tokens';
import { DatabaseModule } from './database/database.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { PrivacyModule } from './modules/privacy/privacy.module';
import { SyncModule } from './modules/sync/sync.module';
import type { EmailSender } from './modules/notifications/ports/email-sender';
import { GOOGLE_ID_TOKEN } from './modules/auth/adapters/better-auth';
import type { GoogleIdTokenVerifier } from './modules/auth/adapters/google-id-token';
import type { Clock } from './common/ports';

/** Replacements for external services, used by tests. */
export interface AppOverrides {
  emailSender?: EmailSender;
  /** Checks Google ID tokens against test keys instead of Google's. */
  googleIdToken?: GoogleIdTokenVerifier;
  /** Moves time forward, e.g. past a deletion's grace period. */
  clock?: Clock;
}

@Module({})
export class AppModule {
  static forRoot(config: ApiConfig, overrides: AppOverrides = {}): DynamicModule {
    return {
      module: AppModule,
      global: true,
      providers: [
        { provide: API_CONFIG, useValue: config },
        { provide: GOOGLE_ID_TOKEN, useValue: overrides.googleIdToken ?? null },
      ],
      exports: [API_CONFIG, GOOGLE_ID_TOKEN],
      imports: [
        CommonModule.forRoot(overrides.clock),
        DatabaseModule,
        NotificationsModule.forRoot(overrides.emailSender),
        AuthModule,
        AccountsModule,
        ProfilesModule,
        SyncModule,
        PrivacyModule,
        HealthModule,
      ],
    };
  }
}
