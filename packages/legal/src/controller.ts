/**
 * Who answers for the personal data (LGPD art. 5, VI, and art. 9). An
 * individual until the company exists; then the controller, the texts and
 * `LEGAL_VERSION` change together, and every account accepts again.
 */
export const CONTROLLER = {
  name: 'Lucas Bueno de Camargo',
  kind: 'pessoa física',
  /** Also the channel of the person in charge of the data (encarregado, art. 41). */
  email: 'privacidade@evully.com.br',
} as const;

/** Shown on every text until a lawyer reviews it (before the public release). */
export const LEGAL_DRAFT = true;

export const LEGAL_DRAFT_NOTICE =
  'Rascunho em revisão: este texto ainda não foi revisado por um advogado e pode mudar antes do lançamento.';
