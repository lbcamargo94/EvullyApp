import { Global, Module, type DynamicModule } from '@nestjs/common';
import type { ApiConfig } from '../../common/config';
import { API_CONFIG } from '../../common/tokens';
import { SmtpEmailSender } from './adapters/smtp-email-sender';
import { EMAIL_SENDER, type EmailSender } from './ports/email-sender';

@Global()
@Module({})
export class NotificationsModule {
  /** `emailSender` replaces SMTP in tests. */
  static forRoot(emailSender?: EmailSender): DynamicModule {
    const provider = emailSender
      ? { provide: EMAIL_SENDER, useValue: emailSender }
      : {
          provide: EMAIL_SENDER,
          useFactory: (config: ApiConfig) => new SmtpEmailSender(config.SMTP_URL, config.MAIL_FROM),
          inject: [API_CONFIG],
        };
    return { module: NotificationsModule, providers: [provider], exports: [EMAIL_SENDER] };
  }
}
