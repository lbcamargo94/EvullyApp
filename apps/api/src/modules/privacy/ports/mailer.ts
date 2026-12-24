import type { EmailMessage } from '../../notifications/ports/email-sender';

/** Sends without blocking the answer; a failure is logged without the address. */
export type Mailer = (message: EmailMessage) => void;

export const MAILER = Symbol('Mailer');
