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

/** "dd/mm/aaaa" in Brasília time, how the e-mails show a deletion date. */
export function brazilianDate(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

/** Code that confirms the deletion of the account (pt-BR). */
export function deletionCodeEmail(to: string, code: string, minutes: number): EmailMessage {
  return {
    to,
    subject: `Excluir sua conta do Evully: ${code}`,
    text: `Use este código para confirmar a exclusão da sua conta do Evully:\n\n${code}\n\nEle vale por ${minutes} minutos. A conta só é apagada 30 dias depois da confirmação, e até lá você pode cancelar.${SIGNATURE}`,
  };
}

/** The deletion is scheduled; how to cancel it (pt-BR). */
export function deletionScheduledEmail(to: string, dueAt: string): EmailMessage {
  return {
    to,
    subject: 'Sua conta do Evully será excluída',
    text: `Recebemos o pedido para excluir sua conta do Evully. Ela e os dados guardados no servidor serão apagados em ${brazilianDate(dueAt)}.\n\nAté lá, para cancelar, entre na sua conta pelo app e escolha "Cancelar exclusão". Os dados que estão nos seus aparelhos continuam neles.\n\nSe não foi você, entre na conta, cancele a exclusão e troque a senha.\n\nEvully`,
  };
}

/** The deletion was cancelled (pt-BR). */
export function deletionCancelledEmail(to: string): EmailMessage {
  return {
    to,
    subject: 'A exclusão da sua conta do Evully foi cancelada',
    text: `A exclusão da sua conta do Evully foi cancelada. A conta e os dados continuam como estavam, e a sincronização volta a funcionar.${SIGNATURE}`,
  };
}
