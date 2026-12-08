/** Number formats shared by the local Coach's sentence templates (README §21.6). */
const one = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export const formatWhole = (value: number) => whole.format(value);

/** One decimal at most, such as "2,4". */
export const formatOne = (value: number) => one.format(value);

/** Kilograms without sign, such as "1,2 kg". */
export const kgOf = (value: number) => `${one.format(Math.abs(value))} kg`;

/** Kilograms with sign, such as "−0,3 kg" or "+0,2 kg". */
export const signedKg = (value: number) => {
  const sign = value < 0 ? '−' : value > 0 ? '+' : '';
  return `${sign}${one.format(Math.abs(value))} kg`;
};

/** Minutes as "7h30". */
export const hoursOf = (minutes: number) => {
  const rounded = Math.round(minutes);
  return `${Math.floor(rounded / 60)}h${String(rounded % 60).padStart(2, '0')}`;
};

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** A range as "26/11 a 02/12". */
export const rangeOf = (range: { from: string; to: string }) =>
  `${dayMonth(range.from)} a ${dayMonth(range.to)}`;
