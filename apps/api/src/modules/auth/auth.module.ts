import { Global, Logger, Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { ApiConfig } from '../../common/config';
import { CLOCK, ID_GENERATOR, type Clock, type IdGenerator } from '../../common/ports';
import { API_CONFIG } from '../../common/tokens';
import { DATABASE } from '../../database/database.module';
import type { Database } from '../../database/schema';
import { AccountsModule } from '../accounts/accounts.module';
import { EnsureHousehold } from '../accounts/application/ensure-household';
import { EMAIL_SENDER, type EmailSender } from '../notifications/ports/email-sender';
import { AccountThrottle } from './adapters/account-throttle';
import { AuthController } from './adapters/auth.controller';
import { AUTH, createAuth, GOOGLE_ID_TOKEN } from './adapters/better-auth';
import type { GoogleIdTokenVerifier } from './adapters/google-id-token';
import { SessionGuard } from './adapters/session.guard';

const logger = new Logger('Auth');

@Global()
@Module({
  imports: [AccountsModule],
  controllers: [AuthController],
  providers: [
    {
      provide: AUTH,
      useFactory: (
        config: ApiConfig,
        db: Kysely<Database>,
        ids: IdGenerator,
        email: EmailSender,
        ensureHousehold: EnsureHousehold,
        googleIdToken: GoogleIdTokenVerifier | null,
      ) =>
        createAuth({
          config,
          db,
          ids,
          // Never logs the address or the code (SECURITY.md §4.2).
          sendEmail: (message) => {
            email.send(message).catch(() => logger.warn('E-mail delivery failed'));
          },
          log: (level, message) => logger[level](message),
          onAccountCreated: (account) => ensureHousehold.execute(account),
          ...(googleIdToken ? { googleIdToken } : {}),
        }),
      inject: [API_CONFIG, DATABASE, ID_GENERATOR, EMAIL_SENDER, EnsureHousehold, GOOGLE_ID_TOKEN],
    },
    {
      provide: AccountThrottle,
      useFactory: (config: ApiConfig, db: Kysely<Database>, clock: Clock, ids: IdGenerator) =>
        new AccountThrottle(db, config.AUTH_SECRET, clock, ids),
      inject: [API_CONFIG, DATABASE, CLOCK, ID_GENERATOR],
    },
    SessionGuard,
  ],
  exports: [AUTH, SessionGuard],
})
export class AuthModule {}
