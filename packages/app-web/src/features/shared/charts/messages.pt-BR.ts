const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export const chartPartsMessages = {
  other: 'Outros',
  showTable: 'Ver como tabela',
  part: 'Parte',
  value: 'Valor',
  share: 'Parte do total',
  percent: (value: number) => `${whole.format(value)}%`,
  donutAlt: (title: string, parts: string[]) =>
    `Gráfico de rosca de ${title.toLowerCase()}: ${parts.join('; ')}.`,
  barsAlt: (title: string, parts: string[]) => `${title}: ${parts.join('; ')}.`,
  partText: (label: string, value: string, percent: string) => `${label}, ${value}, ${percent}`,
} as const;
