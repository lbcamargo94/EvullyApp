import type {
  CoachConversationKind,
  CoachError,
  CoachModule,
  CoachProposalStatus,
} from '@evully/contracts';

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const whole = new Intl.NumberFormat('pt-BR');

export const formatCoachDate = (iso: string) => dateTime.format(new Date(iso));

export const coachModuleLabels: Record<CoachModule, string> = {
  body: 'Peso e medidas',
  training: 'Treinos',
  nutrition: 'Nutrição',
  sleep: 'Sono',
  activity: 'Cardio e passos',
  habits: 'Hábitos',
};

export const coachMessages = {
  title: 'Coach',
  subtitle: 'Experimental. Perguntas sobre os seus números, respondidas pela OpenAI.',
  experimental: 'Experimental',
  localSubtitle: 'Acompanhamento calculado no seu computador, sem IA e sem internet.',
  emptyLocal: 'Peça o check-in da semana ou escolha uma pergunta pronta.',
  checkInTitle: 'Check-in da semana',
  checkInHint:
    'Os últimos 7 dias comparados com as metas, por regras fixas. Nada sai do computador.',
  checkIn: 'Fazer o check-in da semana',
  checkInError: 'Não foi possível fazer o check-in. Tente de novo.',
  questionsTitle: 'Perguntas prontas',
  questionsHint:
    'Cada resposta lê os últimos 30 dias, comparados com os 30 anteriores, no seu computador.',
  questionError: 'Não foi possível responder a pergunta. Tente de novo.',
  localMeta: 'Montado no seu computador, sem IA',
  localNotice: 'Feito por regras fixas com os seus números. Não é orientação médica.',
  showUsed: 'Ver os números usados',
  usedTitle: 'Números usados',
  usedDescription: (version: string) =>
    `Regras ${version}, com estes números dos últimos 7 dias e dos 7 anteriores:`,
  setupTitle: 'Falta configurar o Coach',
  setupBody: 'Salve uma chave de API e escolha um modelo em Configurações › Coach.',
  openSettings: 'Abrir Configurações',
  conversations: 'Conversas',
  newConversation: 'Nova conversa',
  noConversations: 'Nenhuma conversa ainda.',
  deleteConversation: (title: string) => `Apagar a conversa "${title}"`,
  deleteTitle: 'Apagar esta conversa?',
  deleteBody: 'A conversa some da lista. O registro de uso continua.',
  deleteConfirm: 'Apagar',
  cancel: 'Cancelar',
  contextTitle: 'O que enviar com a pergunta',
  contextHint:
    'Vão só os números calculados no seu computador para estes módulos. Exames de saúde nunca são enviados.',
  modulesLabel: 'Módulos',
  periodLabel: 'Período',
  periods: { '7': '7 dias', '15': '15 dias', '30': '30 dias', '60': '60 dias' },
  questionLabel: 'Sua pergunta',
  questionPlaceholder: 'Ex.: como foi meu último mês de treino?',
  send: 'Enviar',
  sending: 'Enviando…',
  you: 'Você',
  coach: 'Evully Coach',
  answerMeta: (model: string | null, tokens: number | null) =>
    [model, tokens === null ? null : `${whole.format(tokens)} tokens`].filter(Boolean).join(' · '),
  answerNotice: 'Resposta gerada por IA a partir dos seus números. Não é orientação médica.',
  showSent: 'Ver o que foi enviado',
  sentTitle: 'O que foi enviado',
  sentDescription: (version: string, earlier: number) =>
    `Instruções ${version}, ${earlier === 0 ? 'sem mensagens anteriores' : `${earlier} mensagens anteriores desta conversa, em texto`}, a pergunta e este contexto:`,
  instructionsTitle: 'Instruções fixas do Coach',
  close: 'Fechar',
  emptyChat: 'Escolha o que enviar e faça uma pergunta.',
  summariesTitle: 'Resumos',
  summariesHint:
    'Só quando você pedir. Vão os módulos marcados abaixo, dos últimos 7 ou 30 dias, comparados com o período anterior.',
  weekSummary: 'Resumo da semana',
  monthSummary: 'Resumo do mês',
  summaryNeedsModules: 'Marque ao menos um módulo para pedir um resumo.',
  kindBadges: {
    summary: 'Resumo',
    proposal: 'Proposta',
    checkin: 'Check-in',
    question: 'Pergunta',
  } satisfies Record<Exclude<CoachConversationKind, 'chat'>, string>,
  summaryErrorTitle: 'O resumo não foi pedido',
  errors: {
    invalid_key: 'A OpenAI recusou a chave. Confira em Configurações › Coach.',
    no_access: 'A chave não tem acesso a este modelo. Escolha outro em Configurações › Coach.',
    rate_limited: 'A OpenAI limitou as chamadas agora. Espere um pouco ou confira os créditos.',
    network: 'Não foi possível falar com a OpenAI. Confira a internet e tente de novo.',
    provider_error: 'A OpenAI não respondeu como esperado. Tente de novo.',
    no_key: 'Salve uma chave em Configurações › Coach.',
    no_model: 'Escolha um modelo em Configurações › Coach.',
  } satisfies Record<CoachError, string>,
  errorTitle: 'A pergunta não foi enviada',
  unexpected: 'Algo deu errado. Sua pergunta continua no campo; tente de novo.',
  summaryUnexpected: 'Algo deu errado. Tente pedir o resumo de novo.',
};

const decidedLabels: Record<Exclude<CoachProposalStatus, 'open'>, string> = {
  accepted: 'Aceita',
  edited: 'Editada e aceita',
  rejected: 'Rejeitada',
};

export const proposalMessages = {
  title: 'Meta nutricional',
  hint: 'O app calcula algumas opções a partir da sua meta atual e o Coach escolhe uma e explica. Nada muda sem você aceitar.',
  needsTarget: 'Defina uma meta em Configurações › Nutrição para pedir uma proposta.',
  needsNutrition: 'Marque Nutrição abaixo para pedir uma proposta de meta.',
  proposeTarget: 'Propor meta nutricional',
  localHint:
    'Regras fixas leem a tendência de peso das últimas 3 semanas e os dias com alimentação registrada, e propõem 100 kcal a mais ou a menos e proteína a partir de 1,6 g/kg. Nada muda sem você aceitar.',
  reviewTarget: 'Revisar minha meta',
  errorTitle: 'A proposta não foi pedida',
  unexpected: 'Algo deu errado. Tente pedir a proposta de novo.',
  cardTitle: 'Proposta de meta nutricional',
  status: { open: 'Aguardando sua decisão', ...decidedLabels } satisfies Record<
    CoachProposalStatus,
    string
  >,
  target: 'Meta',
  current: 'Meta atual',
  proposed: 'Proposta',
  applied: 'Salva',
  labels: {
    caloriesKcal: 'Calorias (kcal)',
    proteinG: 'Proteína (g)',
    carbohydrateG: 'Carboidratos (g)',
    fatG: 'Gorduras (g)',
  },
  fieldLabels: {
    caloriesKcal: 'Calorias (kcal)',
    proteinG: 'Proteína (g)',
    carbohydrateG: 'Carboidratos (g), opcional',
    fatG: 'Gorduras (g), opcional',
  },
  number: (value: number) => whole.format(value),
  optionsTitle: 'Opções calculadas pelo app',
  optionsBody: (calories: number[], protein: number[]) =>
    `Calorias: ${calories.map((v) => whole.format(v)).join(', ')} kcal. Proteína: ${protein.map((v) => whole.format(v)).join(', ')} g. O Coach só pôde escolher entre elas; carboidratos e gorduras ficam como estão, a menos que você edite.`,
  decided: (status: CoachProposalStatus, at: string) =>
    status === 'open' ? '' : `${decidedLabels[status]} em ${formatCoachDate(at)}.`,
  stale: 'Sua meta mudou depois desta proposta.',
  staleTitle: 'Aceitar uma proposta antiga?',
  staleBody:
    'Sua meta mudou depois desta proposta. Aceitar salva os valores da proposta como a nova meta a partir de hoje.',
  accept: 'Aceitar',
  edit: 'Editar',
  reject: 'Rejeitar',
  saveEdited: 'Salvar como nova meta',
  invalid: 'Confira os valores: calorias e proteína são obrigatórias, em números inteiros.',
  decideErrorTitle: 'A decisão não foi salva',
  decideError: 'Algo deu errado. Tente de novo.',
};

const repsText = (min: number | null, max: number | null) =>
  min === null ? '' : min === max ? ` × ${min}` : ` × ${min}–${max}`;

export const workoutProposalMessages = {
  title: 'Plano de treino',
  hint: 'O app calcula opções para cada exercício do plano (séries, faixa de repetições e troca por outro do mesmo grupo) e o Coach escolhe até três mudanças. Nada muda sem você aceitar.',
  plan: 'Plano',
  needsPlan: 'Crie um plano com exercícios em Treinos para pedir uma proposta.',
  needsTraining: 'Marque Treinos abaixo para pedir uma proposta de treino.',
  proposeWorkout: 'Propor ajuste de treino',
  localHint:
    'Regras fixas leem as últimas 4 semanas: um exercício com a carga parada passa para a próxima faixa de repetições e um que não foi feito é trocado por outro do mesmo grupo. Até três mudanças; nada muda sem você aceitar.',
  reviewWorkout: 'Revisar meu plano de treino',
  errorTitle: 'A proposta não foi pedida',
  unexpected: 'Algo deu errado. Tente pedir a proposta de novo.',
  cardTitle: (plan: string) => `Proposta para o plano ${plan}`,
  state: (s: { exercise: string; sets: number; minReps: number | null; maxReps: number | null }) =>
    `${s.exercise} · ${s.sets} ${s.sets === 1 ? 'série' : 'séries'}${repsText(s.minReps, s.maxReps)}`,
  changeLabel: (day: string, exercise: string) => `${day}: ${exercise}`,
  notApplied: 'Não aplicada: o exercício saiu do plano ou da biblioteca.',
  stale:
    'O plano mudou depois desta proposta. As mudanças em exercícios que saíram do plano são puladas.',
  staleTitle: 'Aceitar uma proposta antiga?',
  staleBody:
    'O plano mudou depois desta proposta. Aceitar aplica as mudanças aos exercícios que ainda estão no plano, com os valores da proposta.',
  editHint: 'Desmarque as mudanças que você não quer aplicar.',
  keepOne: 'Marque pelo menos uma mudança.',
  saveEdited: 'Aplicar as marcadas',
};

/** "Relatório para o profissional" (README §21.6). */
export const reportMessages = {
  title: 'Relatório para o profissional',
  hint: 'Um PDF feito no seu computador para levar à consulta: o que mudou, o que está fora da meta, suas perguntas e os números do período. Nada é enviado.',
  period: 'Período',
  days: (days: number) => `Últimos ${days} dias`,
  modules: 'Módulos do relatório',
  exams: 'Exames (só os resultados fora da faixa)',
  generate: 'Gerar relatório em PDF',
  saved: (fileName: string) => `Relatório salvo: ${fileName}`,
  error: 'Não foi possível gerar o relatório. Tente de novo.',
  questionsTitle: 'Perguntas para a consulta',
  noQuestions: 'Anote aqui o que você quer perguntar; elas entram na primeira página.',
  newQuestion: 'Nova pergunta',
  addQuestion: 'Adicionar',
  removeQuestion: (text: string) => `Remover a pergunta "${text}"`,
} as const;
