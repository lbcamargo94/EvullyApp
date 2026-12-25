import { LEGAL_VERSION } from '@evully/domain';

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** "24 de dezembro de 2026", from the version date; no time zone involved. */
export function legalVersionLabel(version: string = LEGAL_VERSION): string {
  const [year, month, day] = version.split('-').map(Number);
  return `${day} de ${MONTHS[(month ?? 1) - 1]} de ${year}`;
}
