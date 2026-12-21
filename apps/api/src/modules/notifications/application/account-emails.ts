import type { EmailMessage } from '../ports/email-sender';

const SIGNATURE = '\n\nSe não foi você, ignore este e-mail.\n\nEvully';

/** Code that confirms the e-mail of a new account (pt-BR). */
export function verificationEmail(to: string, code: string, minutes: number): EmailMessage {
  return {
    to,
    subject: `Seu código do Evully: ${code}`,
    text: `Use este código para confirmar seu e-mail no Evully:\n\n${code}\n\nEle vale por ${minutes} minutos.${SIGNATURE}`,
  };
}

/** Code that lets the account choose a new password (pt-BR). */
export function passwordResetEmail(to: string, code: string, minutes: number): EmailMessage {
  return {
    to,
    subject: `Redefinir sua senha do Evully: ${code}`,
    text: `Use este código para criar uma nova senha no Evully:\n\n${code}\n\nEle vale por ${minutes} minutos.${SIGNATURE}`,
  };
}
