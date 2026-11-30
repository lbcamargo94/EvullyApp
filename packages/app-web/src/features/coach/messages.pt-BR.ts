import type { CoachError, CoachModule } from '@evully/contracts';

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
  summaryBadge: 'Resumo',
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
