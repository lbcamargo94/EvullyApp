import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { ApiConfig } from '../../src/common/config';
import { createApp } from '../../src/create-app';
import { createDatabase } from '../../src/database/connection';
import { migrateToLatest } from '../../src/database/migrator';
import type { EmailMessage, EmailSender } from '../../src/modules/notifications/ports/email-sender';

export const ALLOWED = ['ana@example.com', 'bia@example.com', 'carla@example.com'];

export function testConfig(databaseUrl: string): ApiConfig {
  return {
    NODE_ENV: 'test',
    API_HOST: '127.0.0.1',
    API_PORT: 3000,
    API_PUBLIC_URL: 'http://127.0.0.1:3000',
    DATABASE_URL: databaseUrl,
    AUTH_SECRET: 'test-secret-with-at-least-32-characters!',
    SMTP_URL: 'smtp://127.0.0.1:1025',
    MAIL_FROM: 'Evully <no-reply@example.com>',
    SIGNUP_ALLOWLIST: ALLOWED,
  };
}

/** Keeps every e-mail in memory instead of sending it. */
export class FakeEmail implements EmailSender {
  readonly sent: EmailMessage[] = [];

  send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  /** The last 6-digit code sent to an address. */
  lastCode(to: string): string {
    const message = this.sent.findLast((m) => m.to === to);
    const code = message?.text.match(/\b\d{6}\b/)?.[0];
    if (!code) throw new Error(`No code sent to ${to}`);
    return code;
  }
}

export async function startApp(
  databaseUrl: string,
  email: EmailSender = new FakeEmail(),
): Promise<NestFastifyApplication> {
  const db = createDatabase(databaseUrl);
  try {
    await migrateToLatest(db);
  } finally {
    await db.destroy();
  }
  const app = await createApp(testConfig(databaseUrl), { emailSender: email });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
