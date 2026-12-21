import nodemailer from 'nodemailer';
import type { EmailMessage, EmailSender } from '../ports/email-sender';

/** SMTP delivery: Mailpit locally, the e-mail provider in production (BACKEND.md §12). */
export class SmtpEmailSender implements EmailSender {
  private readonly transport;

  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport(smtpUrl);
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...message });
  }
}
