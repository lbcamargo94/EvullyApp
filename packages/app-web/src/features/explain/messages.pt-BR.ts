/** "Por que este número?" (README §21.6). */
export const explainMessages = {
  open: 'Por que este número?',
  weightTrendTitle: 'Peso (tendência)',
  weightTrend: (window: number, min: number) =>
    `É a média do peso de cada dia com pesagem nos últimos ${window} dias. Em um dia com mais de uma pesagem, vale a mais recente. Precisa de pesagens em pelo menos ${min} desses ${window} dias.`,
  weightTrendMissing: (min: number) =>
    `Ainda não há pesagens em ${min} dias desta janela, então a tendência não aparece.`,
  weightCurrentTitle: 'Peso de hoje',
  weightCurrent: 'É a pesagem mais recente registrada.',
  sinceStart:
    'A variação compara com o primeiro peso do projeto (ou o primeiro registrado, sem projeto).',
  windowLabel: (from: string, to: string) => `Dias lidos: ${from} a ${to}`,
  usedDays: 'Pesagens usadas',
  noDays: 'Nenhuma pesagem nestes dias.',
  nutrient: { calories: 'Calorias de hoje', protein: 'Proteína de hoje' },
  nutrientHow:
    'É a soma dos alimentos marcados como consumidos hoje. Os planejados e ainda não marcados não entram.',
  consumedLogs: 'Alimentos consumidos',
  plannedLogs: 'Planejados, ainda não marcados',
  target: 'Meta em vigor',
  targetSince: 'Meta em vigor desde',
  noTarget: 'Sem meta definida',
  ofTarget: 'Da meta',
  volumeTitle: 'Volume de treino',
  volumeHow:
    'É a soma de carga × repetições de cada série concluída com carga nos treinos do período. Séries sem carga não entram.',
  workouts: 'Treinos no período',
  sets: 'Séries',
  volume: 'Volume',
  periodDays: (days: number) => `Período: últimos ${days} dias.`,
} as const;
