import { Logger, Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { ApiConfig } from '../../common/config';
import { CLOCK, ID_GENERATOR, type Clock, type IdGenerator } from '../../common/ports';
import { API_CONFIG } from '../../common/tokens';
import { DATABASE } from '../../database/database.module';
import type { Database } from '../../database/schema';
import { KyselyHouseholdRepository } from '../accounts/adapters/kysely-household-repository';
import { EMAIL_SENDER, type EmailSender } from '../notifications/ports/email-sender';
import { KyselyProfileRepository } from '../profiles/adapters/kysely-profile-repository';
import { KyselySyncStore } from '../sync/adapters/kysely-sync-store';
import { AccountPurgeJob } from './adapters/account-purge-job';
import { HmacSecretCodes } from './adapters/hmac-secret-codes';
import { KyselyPrivacyRepository } from './adapters/kysely-privacy-repository';
import { PrivacyController } from './adapters/privacy.controller';
import {
  CancelAccountDeletion,
  ConfirmAccountDeletion,
  SendDeletionCode,
  type DeletionDeps,
} from './application/account-deletion';
import { AcceptConsent } from './application/accept-consent';
import { ExportAccount } from './application/export-account';
import { PurgeDueAccounts } from './application/purge-accounts';
import { PRIVACY_REPOSITORY, type PrivacyRepository } from './ports/privacy-repository';

const DELETION_DEPS = Symbol('DeletionDeps');
const logger = new Logger('Privacy');

/** Data subject rights: export, consents and account deletion (BACKEND.md §6, §14). */
@Module({
  controllers: [PrivacyController],
  providers: [
    {
      provide: PRIVACY_REPOSITORY,
      useFactory: (db: Kysely<Database>) => new KyselyPrivacyRepository(db),
      inject: [DATABASE],
    },
    {
      provide: DELETION_DEPS,
      useFactory: (
        repository: PrivacyRepository,
        config: ApiConfig,
        email: EmailSender,
        clock: Clock,
      ): DeletionDeps => ({
        repository,
        codes: new HmacSecretCodes(config.AUTH_SECRET),
        // Never logs the address or the code (SECURITY.md §4.2).
        mail: (message) => {
          email.send(message).catch(() => logger.warn('E-mail delivery failed'));
        },
        clock,
      }),
      inject: [PRIVACY_REPOSITORY, API_CONFIG, EMAIL_SENDER, CLOCK],
    },
    {
      provide: SendDeletionCode,
      useFactory: (deps: DeletionDeps) => new SendDeletionCode(deps),
      inject: [DELETION_DEPS],
    },
    {
      provide: ConfirmAccountDeletion,
      useFactory: (deps: DeletionDeps) => new ConfirmAccountDeletion(deps),
      inject: [DELETION_DEPS],
    },
    {
      provide: CancelAccountDeletion,
      useFactory: (deps: DeletionDeps) => new CancelAccountDeletion(deps),
      inject: [DELETION_DEPS],
    },
    {
      provide: AcceptConsent,
      useFactory: (repository: PrivacyRepository, clock: Clock, ids: IdGenerator) =>
        new AcceptConsent({ repository, clock, ids }),
      inject: [PRIVACY_REPOSITORY, CLOCK, ID_GENERATOR],
    },
    {
      provide: ExportAccount,
      useFactory: (repository: PrivacyRepository, db: Kysely<Database>, clock: Clock) =>
        new ExportAccount({
          repository,
          households: new KyselyHouseholdRepository(db),
          profiles: new KyselyProfileRepository(db),
          store: new KyselySyncStore(db),
          clock,
        }),
      inject: [PRIVACY_REPOSITORY, DATABASE, CLOCK],
    },
    {
      provide: PurgeDueAccounts,
      useFactory: (repository: PrivacyRepository, clock: Clock) =>
        new PurgeDueAccounts(repository, clock),
      inject: [PRIVACY_REPOSITORY, CLOCK],
    },
    AccountPurgeJob,
  ],
  exports: [PurgeDueAccounts],
})
export class PrivacyModule {}
