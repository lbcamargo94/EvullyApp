export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Sends transactional e-mail. Implementations never log addresses or bodies. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export const EMAIL_SENDER = Symbol('EmailSender');
