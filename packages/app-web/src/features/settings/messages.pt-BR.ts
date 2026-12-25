const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const settingsMessages = {
  title: 'Configurações',
  backupTitle: 'Backup',
  lastBackup: 'Último backup',
  never: 'Nenhum backup ainda',
  lastBackupValue: (iso: string, kind: string) => `${dateTime.format(new Date(iso))} · ${kind}`,
  kinds: {
    manual: 'manual',
    automatic: 'automático',
    'pre-migration': 'antes de atualização',
    'pre-delete': 'antes de apagar um perfil',
    'pre-restore': 'antes de restaurar',
    'pre-import': 'antes de importar um perfil',
  },
  backupNow: 'Fazer backup agora',
  backingUp: 'Fazendo backup…',
  backupDone: (fileName: string) => `Backup salvo: ${fileName}`,
  backupFailed: 'Não foi possível fazer o backup. Tente outra pasta.',
  automatic: 'Backup automático ao fechar',
  automaticHint: 'Uma vez por dia, ao fechar o Evully. Mantém as últimas 10 cópias.',
  defaultFolder: (dir: string) => `Cópias em ${dir}`,
  extraFolder: 'Pasta adicional',
  extraFolderHint:
    'Ex.: uma pasta do OneDrive, para ter uma cópia fora deste computador. Não coloque o banco do Evully em pastas sincronizadas: use-as só para backup.',
  noExtraFolder: 'Nenhuma pasta adicional',
  chooseFolder: 'Escolher pasta',
  changeFolder: 'Trocar pasta',
  removeFolder: 'Remover',
  restoreTitle: 'Restaurar backup',
  restoreHint:
    'Substitui os dados de todos os perfis pelos de um backup. Antes, o Evully faz um backup do estado atual.',
  restoreOpen: 'Escolher backup',
  restoreClose: 'Fechar',
  restoreNone: 'Nenhum backup encontrado nas pastas de backup.',
  restoreFolder: { default: 'Pasta padrão', extra: 'Pasta adicional' },
  restoreChoose: 'Restaurar',
  restoreBrowse: 'Procurar outro arquivo…',
  restoreConfirmTitle: 'Restaurar este backup?',
  restoreFrom: (fileName: string, iso: string, version: string) =>
    `${fileName}, de ${dateTime.format(new Date(iso))} (Evully ${version}).`,
  restoreProfiles: (names: string) => `Perfis no backup: ${names}.`,
  restoreNoProfiles: 'O backup não tem perfis.',
  restoreWarning:
    'Os dados atuais de todos os perfis serão substituídos. O Evully faz um backup do estado atual e reinicia para concluir.',
  restoreConfirm: 'Substituir e reiniciar',
  recoveryWarning:
    'Os dados deste backup substituem o arquivo danificado. O arquivo danificado é guardado na pasta de dados com o nome evully-danificado-… e nunca é apagado. O Evully reinicia para concluir.',
  restoreRestarting: 'Reiniciando…',
  restoreCancel: 'Cancelar',
  restoreFailed: 'Não foi possível restaurar este backup.',
  restoreErrors: {
    'backup.restore_invalid': 'Este arquivo não é um backup do Evully.',
    'backup.restore_corrupt': 'O backup está danificado e não pode ser restaurado.',
    'backup.restore_newer':
      'Este backup é de uma versão mais nova do Evully. Atualize o app antes de restaurar.',
    'backup.restore_not_found': 'O backup não foi encontrado. Atualize a lista.',
    'backup.restore_expired': 'Escolha o backup novamente.',
  } as Record<string, string>,
  errorTitle: 'O último backup automático falhou.',
  errorBody: (iso: string) =>
    `Em ${dateTime.format(new Date(iso))}. Faça um backup manual ou confira a pasta adicional.`,
  errorAction: 'Ver backup',
  dismiss: 'Dispensar',

  tabs: {
    tracking: 'Acompanhamento',
    project: 'Projeto',
    nutrition: 'Nutrição',
    workouts: 'Treino',
    signals: 'Sinais',
    reminders: 'Lembretes',
    health: 'Saúde',
    coach: 'Coach',
    profile: 'Perfil',
    general: 'Geral e backup',
    about: 'Sobre',
  },
  saved: 'Salvo.',
  genericError: 'Não foi possível salvar. Tente novamente.',
  cancel: 'Cancelar',
} as const;

export const trackingSettingsMessages = {
  weightTitle: 'Peso no painel',
  weightHint: 'Vale a partir de hoje. O histórico de configurações é mantido.',
  measuresTitle: 'Medidas acompanhadas',
  measuresHint:
    'Marque as medidas que quer registrar e ajuste a ordem. Medidas desmarcadas saem do formulário, mas o histórico continua guardado.',
  tracked: 'Acompanhando',
  available: 'Disponíveis',
  moveUp: (name: string) => `Subir ${name}`,
  moveDown: (name: string) => `Descer ${name}`,
  saveMeasures: 'Salvar medidas',
  pickOne: 'Escolha pelo menos uma medida.',
  tagsTitle: 'Etiquetas de contexto',
  tagsHint: 'Usadas para marcar pesagens. Remover uma etiqueta não apaga pesagens.',
  noTags: 'Nenhuma etiqueta.',
  rename: (name: string) => `Renomear ${name}`,
  remove: (name: string) => `Remover ${name}`,
  tagName: 'Nome da etiqueta',
  save: 'Salvar',
  removeTagTitle: 'Remover etiqueta?',
  removeTagBody: (name: string) =>
    `“${name}” deixa de aparecer nas pesagens e no formulário. As pesagens continuam salvas.`,
  removeTagConfirm: 'Remover etiqueta',
  redoTitle: 'Questionário de acompanhamento',
  redoHint:
    'Refaça as perguntas para receber uma nova sugestão de medidas e de exibição do peso. Seu projeto ativo é mantido.',
  redo: 'Refazer questionário',
} as const;

export const rateBandMessages = {
  title: 'Faixa de ritmo (opcional)',
  hint: 'Quanto você quer que o peso mude por semana, em kg. Use números negativos para perda (ex.: −0,75 a −0,25). Só o sinal "Ritmo fora da faixa" usa esta faixa; o Evully não sugere valores.',
  min: 'Mínimo (kg/semana)',
  max: 'Máximo (kg/semana)',
  save: 'Salvar faixa',
  clear: 'Remover faixa',
  invalid: 'Use números como −0,75 ou 0,25.',
  bothEnds: 'Preencha o mínimo e o máximo, ou deixe os dois vazios.',
  inverted: 'O mínimo precisa ser menor ou igual ao máximo.',
  errors: {
    'project.rate_band_incomplete': 'Preencha o mínimo e o máximo, ou deixe os dois vazios.',
    'project.rate_band_inverted': 'O mínimo precisa ser menor ou igual ao máximo.',
    'project.rate_band_out_of_range': 'Use valores entre −2 e +2 kg por semana.',
  } as Record<string, string>,
};

export const projectSettingsMessages = {
  activeTitle: 'Projeto ativo',
  newTitle: 'Novo projeto',
  newHint: 'Você não tem um projeto ativo. Crie um para o painel mostrar em que dia você está.',
  objective: 'Objetivo',
  save: 'Salvar alterações',
  create: 'Criar projeto',
  saving: 'Salvando…',
  complete: 'Concluir projeto',
  completeTitle: 'Concluir este projeto?',
  completeBody: (name: string) =>
    `“${name}” vai para os projetos anteriores. Seus registros continuam salvos e você poderá criar um novo projeto.`,
  completedTitle: (name: string) => `“${name}” foi concluído`,
  completedBody:
    'Quer revisar o que acompanhar daqui em diante? Refaça o questionário para receber uma nova sugestão. Depois, crie o próximo projeto aqui.',
  redo: 'Refazer questionário',
  pastTitle: 'Projetos anteriores',
  noPast: 'Nenhum projeto concluído ainda.',
  period: (start: string, end: string) => `${start} a ${end}`,
  status: { active: 'Ativo', completed: 'Concluído', archived: 'Arquivado' },
} as const;

/** Error codes that are not tied to a form field. */
export const settingsErrorByCode: Record<string, string> = {
  'project.not_found': 'Projeto não encontrado. Recarregue a tela.',
  'project.not_active': 'Este projeto já foi concluído.',
  'tag.not_found': 'Etiqueta não encontrada. Recarregue a tela.',
  'measurement.unknown_type': 'Medida desconhecida. Recarregue a tela.',
  'profile.not_found': 'Perfil não encontrado. Recarregue a tela.',
  'profile.name_mismatch': 'O nome digitado não confere.',
  'backup.failed': 'Não foi possível fazer o backup. Nada foi apagado.',
};

export const generalSettingsMessages = {
  themeTitle: 'Tema',
  themes: {
    system: { title: 'Igual ao Windows', description: 'Segue o tema claro ou escuro do sistema.' },
    light: { title: 'Claro', description: 'Fundo claro sempre.' },
    dark: { title: 'Escuro', description: 'Fundo escuro sempre.' },
  },
  inactivityTitle: 'Voltar à seleção de perfil',
  inactivityHint:
    'Depois de um tempo sem uso, o Evully volta para a tela de perfis, para ninguém ver os dados de outra pessoa.',
  inactivity: (minutes: number) => (minutes === 0 ? 'Nunca' : `Após ${minutes} minutos`),
} as const;

export const profileSettingsMessages = {
  currentTitle: 'Este perfil',
  currentHint: (name: string) =>
    `Você está usando o perfil ${name}. Arquivar tira o perfil da tela de seleção, mas guarda todos os dados.`,
  editData: 'Editar dados do perfil',
  archive: 'Arquivar este perfil',
  archiveTitle: 'Arquivar este perfil?',
  archiveBody: (name: string) =>
    `“${name}” sai da tela de seleção. Nada é apagado e você pode restaurar o perfil aqui em Configurações › Perfil.`,
  archivedTitle: 'Perfis arquivados',
  noArchived: 'Nenhum perfil arquivado.',
  archivedOn: (date: string) => `Arquivado em ${date}`,
  restore: (name: string) => `Restaurar ${name}`,
  restoreLabel: 'Restaurar',
  restored: (name: string) => `${name} voltou para a tela de seleção.`,
  deleteLabel: 'Apagar definitivamente',
  delete: (name: string) => `Apagar ${name} definitivamente`,
  deleteTitle: 'Apagar definitivamente?',
  deleteBody: (name: string) =>
    `Todos os dados de “${name}” (pesos, medidas, projetos e configurações) serão apagados deste computador. Antes, o Evully faz um backup automático na pasta de backups.`,
  deleteTypeName: (name: string) => `Digite “${name}” para confirmar`,
  deleteConfirm: 'Apagar definitivamente',
  deleted: (name: string) => `${name} foi apagado. O backup foi salvo antes.`,
  deleting: 'Fazendo backup e apagando…',
} as const;

export const exportMessages = {
  title: 'Exportar dados',
  hint: 'Salva uma cópia dos dados deste perfil para guardar ou abrir em outro programa. Os outros perfis não entram.',
  json: 'Exportar JSON',
  jsonHint: 'Arquivo completo com todos os registros do perfil, para guardar ou transferir.',
  csv: 'Exportar CSV',
  csvHint:
    'Planilhas por categoria (pesos, medidas, treinos, alimentação, água, sono, cardio e hábitos) num arquivo zip, no formato do Excel.',
  exporting: 'Exportando…',
  done: (fileName: string) => `Dados exportados: ${fileName}`,
  failed: 'Não foi possível exportar. Tente outra pasta.',
  includeHealth: 'Incluir exames de saúde',
  includeHealthHint:
    'Exames são dados sensíveis: só entram no arquivo com esta opção marcada. O backup e a transferência de perfil sempre os levam.',
} as const;

export const healthSettingsMessages = {
  title: 'Saúde',
  description:
    'Área para guardar os seus exames laboratoriais, digitados por você. Começa desligada em cada perfil.',
  enable: 'Mostrar a área Saúde',
  enableHint: 'Desligar só esconde a área: os exames continuam guardados.',
  noticeTitle: 'Antes de ligar a área Saúde',
  noticeBody:
    'O Evully guarda e organiza os seus exames, mas não diagnostica, não indica tratamento e não substitui a avaliação de um profissional de saúde. Leve os resultados a quem acompanha você.',
  noticeConfirm: 'Entendi, ligar',
  cancel: 'Cancelar',
} as const;

export const coachSettingsMessages = {
  title: 'Evully Coach',
  experimental: 'Experimental',
  description:
    'Conversa com IA sobre os seus registros, usando a sua própria chave da OpenAI. Começa desligado em cada perfil.',
  enable: 'Ligar o Coach',
  enableHint: 'Desligar não apaga a chave nem o registro de uso.',
  consentTitle: 'Antes de ligar o Coach',
  consentBody:
    'Quando você usar o Coach, um resumo dos registros que você escolher será enviado à OpenAI, com a sua chave e na sua conta (o uso é cobrado por ela). Os números são calculados no seu computador; a IA só explica e pode errar. Exames de saúde nunca são enviados. Cada resposta mostra o que foi enviado, e nada muda nos seus dados sem você aceitar. O Coach não diagnostica nem substitui um profissional.',
  consentConfirm: 'Concordo, ligar',
  cancel: 'Cancelar',
  provider: 'Provedor: OpenAI',
  keyLabel: 'Chave de API da OpenAI',
  keyHint: 'fica guardada protegida pelo Windows, só neste computador',
  keyPlaceholder: 'sk-…',
  saveKey: 'Salvar chave',
  keySaved: 'Chave salva neste computador.',
  keyNotInBackup: 'A chave não vai para o backup nem para a transferência de perfil.',
  removeKey: 'Remover chave',
  removeTitle: 'Remover a chave deste perfil?',
  removeBody: 'O Coach para de funcionar até você salvar outra chave. O registro de uso continua.',
  removeConfirm: 'Remover',
  encryptionUnavailable:
    'Este computador não consegue proteger a chave agora, então ela não pode ser salva.',
  test: 'Testar conexão',
  testHint: 'Confere a chave sem gastar tokens.',
  testOk: (models: number) =>
    models === 1
      ? 'Conexão funcionando. 1 modelo disponível.'
      : `Conexão funcionando. ${models} modelos disponíveis.`,
  model: 'Modelo',
  modelHint: 'teste a conexão para ver os modelos da sua conta',
  noModel: 'Escolha um modelo',
  usageTitle: 'Registro de uso',
  usageHint: 'Cada chamada à OpenAI, sem o conteúdo enviado.',
  usageTotals: (calls: number, tokens: number) =>
    `Últimos 30 dias: ${calls} ${calls === 1 ? 'chamada' : 'chamadas'}, ${tokens.toLocaleString('pt-BR')} tokens.`,
  usageEmpty: 'Nenhuma chamada ainda.',
  usageEntry: (iso: string, purpose: string, ok: boolean) =>
    `${dateTime.format(new Date(iso))} · ${purpose} · ${ok ? 'ok' : 'falhou'}`,
  purposes: {
    connection_test: 'Teste de conexão',
    chat: 'Conversa',
    summary: 'Resumo',
    proposal: 'Proposta',
  },
  errors: {
    invalid_key: 'A OpenAI recusou a chave. Confira se ela foi copiada inteira.',
    no_access: 'A chave não tem acesso aos modelos. Confira as permissões no painel da OpenAI.',
    rate_limited:
      'A OpenAI limitou as chamadas agora. Espere um pouco ou confira os créditos da conta.',
    network: 'Não foi possível falar com a OpenAI. Confira a internet e tente de novo.',
    provider_error: 'A OpenAI respondeu com um erro. Tente de novo mais tarde.',
    no_key: 'Salve uma chave antes de testar.',
    no_model: 'Escolha um modelo em Configurações › Coach.',
  },
  genericError: 'Não foi possível salvar. Tente novamente.',
} as const;

export const aboutMessages = {
  versionTitle: 'Versão',
  version: (v: string) => `Evully ${v}`,
  development: 'modo de desenvolvimento',
  healthTitle: 'Aviso de saúde',
  licenseTitle: 'Licença',
  referenceTitle: 'Dados de referência',
  referenceBody:
    'A composição dos alimentos em Nutrição › Composição vem da Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada, NEPA/UNICAMP, Campinas, 2011. A tabela vem com o app e funciona sem internet.',
  noticesTitle: 'Avisos de terceiros',
  noticesHint: 'O Evully usa bibliotecas de código aberto. Veja as licenças de cada uma.',
  showNotices: 'Mostrar avisos de terceiros',
  unavailable: 'Não foi possível carregar este texto.',
  openLogs: 'Abrir pasta de logs',
  logsHint: 'Para entender um erro: os logs registram falhas, sem dados pessoais ou de saúde.',
} as const;

export const updateMessages = {
  disabled: 'Atualizações automáticas só funcionam no app instalado.',
  idle: 'O Evully procura versões novas ao abrir o app.',
  checking: 'Procurando atualizações…',
  downloading: (v: string, progress: number) => `Baixando a versão ${v}… ${progress}%`,
  ready: (v: string) => `A versão ${v} está pronta para instalar.`,
  upToDate: 'Você está na versão mais recente.',
  checkedAt: (iso: string) => `verificado em ${dateTime.format(new Date(iso))}`,
  errors: {
    network: 'Não foi possível procurar atualizações. Confira a internet e tente de novo.',
    signature: 'A atualização baixada não passou na verificação de segurança e não será instalada.',
    unknown: 'Não foi possível atualizar agora. Tente de novo mais tarde.',
  },
  progressLabel: 'Download da atualização',
  check: 'Verificar atualizações',
  channel: 'Receber',
  prerelease: 'Pré-versões e versões estáveis',
  stable: 'Somente versões estáveis',
  hint: 'Uma versão já baixada é instalada ao fechar o Evully, ou agora em “Reiniciar e atualizar”. Antes, o Evully faz o backup de fechamento; seus dados em %APPDATA%\\Evully são mantidos.',
  install: 'Reiniciar e atualizar',
  installing: 'Fechando…',
  bannerTitle: (v: string) => `Nova versão ${v} pronta`,
  bannerBody: 'Reinicie agora ou ela será instalada quando você fechar o Evully.',
  later: 'Depois',
} as const;

/** Settings › Lembretes (README §25). */
export const remindersMessages = {
  title: 'Lembretes',
  description:
    'Notificações do Windows para este perfil. Todas começam desligadas e nunca mostram números, só o assunto.',
  names: {
    weighing: 'Pesagem',
    measurements: 'Medidas',
    workout: 'Treino',
    meal: 'Refeições',
    protein: 'Proteína',
    water: 'Água',
    habits: 'Hábitos',
    sleep: 'Sono',
    weekly_summary: 'Resumo semanal',
    pending_records: 'Registros pendentes',
  },
  descriptions: {
    weighing: 'No horário escolhido, se você ainda não se pesou hoje.',
    measurements:
      'No dia e horário escolhidos, se você acompanha medidas e não mediu nos últimos 6 dias.',
    workout: 'Nos dias da semana dos planos ativos, se você ainda não treinou hoje.',
    meal: 'No horário escolhido, se nenhum alimento foi registrado hoje.',
    protein:
      'No horário escolhido, se há meta de proteína, já há alimentos hoje e a proteína ainda está abaixo dela.',
    water:
      'No horário escolhido, se a água de hoje está abaixo da meta (sem meta: se nada foi registrado).',
    habits: 'No horário escolhido, se algum hábito ativo ainda não foi marcado hoje.',
    sleep: 'No horário escolhido, se a noite que terminou hoje ainda não foi registrada.',
    weekly_summary: 'No dia e horário escolhidos, se houve algum registro nos últimos 7 dias.',
    pending_records:
      'No horário escolhido, se ficou algo de dias anteriores: treino em aberto, treino planejado ontem, hábitos ou alimentação de ontem.',
  },
  weekdayOf: (name: string) => `Dia da semana (${name.toLowerCase()})`,
  weekdays: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'],
  timeOf: (name: string) => `Horário (${name.toLowerCase()})`,
  quietTitle: 'Horário silencioso',
  quietHint:
    'Nenhum lembrete aparece nesse intervalo; o que vencer nele aparece quando ele terminar.',
  quietStart: 'Início',
  quietEnd: 'Fim',
  invalidTime: 'Use horários no formato HH:MM.',
  save: 'Salvar lembretes',
  startTitle: 'Iniciar com o Windows',
  startHint:
    'Vale para todos os perfis. O Evully abre na bandeja ao ligar o computador, para os lembretes funcionarem sem abrir a janela.',
} as const;

export const accountMessages = {
  title: 'Conta Evully',
  description:
    'Conecte este perfil à sua conta para ter os mesmos dados em outros computadores. Vão o perfil e todos os registros; exames e o Coach ficam só neste computador.',
  name: 'Nome',
  email: 'E-mail',
  password: 'Senha',
  newPassword: 'Nova senha',
  passwordHint: 'De 10 a 128 caracteres.',
  code: 'Código',
  codeHint: 'Enviamos um código de 6 números para o seu e-mail. Ele vale por 10 minutos.',
  signIn: 'Entrar e conectar',
  signInGoogle: 'Entrar com Google',
  googleWaiting: 'Continue no navegador…',
  createAccount: 'Criar conta',
  haveAccount: 'Já tenho conta',
  forgot: 'Esqueci a senha',
  sendResetCode: 'Enviar código',
  confirm: 'Confirmar e-mail',
  resend: 'Reenviar código',
  resent: 'Enviamos um novo código.',
  resetPassword: 'Redefinir senha',
  back: 'Voltar',
  verified: 'E-mail confirmado. Agora entre para conectar este perfil.',
  passwordChanged: 'Senha alterada. Entre com a nova senha.',
  connectedTo: (name: string, email: string) => `Conectado à conta de ${name} (${email}).`,
  connectedSince: (date: string) => `Desde ${date}.`,
  lastSynced: (when: string) => `Última sincronização: ${when}.`,
  neverSynced: 'Ainda não sincronizado.',
  pending: (count: number) =>
    count === 1 ? '1 alteração aguardando envio.' : `${count} alterações aguardando envio.`,
  syncFailed: 'A última sincronização não terminou',
  syncRetry: 'O Evully tenta de novo a cada 5 minutos enquanto estiver aberto.',
  syncNow: 'Sincronizar agora',
  syncing: 'Sincronizando…',
  noticesTitle: 'Avisos de sincronização',
  noticeDismiss: 'Entendi',
  /** Title of a notice: what the record is and, when it has one, its date. */
  noticeSubject: (table: string, date: string | null) => {
    const subjects: Record<string, string> = {
      profiles: 'Dados do perfil',
      projects: 'Projeto',
      profile_questionnaires: 'Questionário',
      tracking_configs: 'Configuração de acompanhamento',
      profile_measurement_types: 'Medida escolhida',
      tags: 'Etiqueta',
      body_weights: 'Pesagem',
      body_measurements: 'Registro de medidas',
      food_logs: 'Alimento registrado',
      meal_templates: 'Refeição salva',
      nutrition_targets: 'Meta de nutrição',
      water_logs: 'Registro de água',
      exercises: 'Exercício',
      workout_plans: 'Plano de treino',
      workout_days: 'Dia de treino',
      workout_plan_exercises: 'Exercício do plano',
      workout_sessions: 'Treino',
      exercise_performances: 'Exercício de um treino',
      exercise_sets: 'Série de um treino',
      profile_exercise_settings: 'Ajuste de carga de um exercício',
      cardio_sessions: 'Cardio',
      cardio_targets: 'Meta de cardio',
      habit_definitions: 'Hábito',
      habit_logs: 'Registro de hábito',
      sleep_logs: 'Noite de sono',
      sleep_targets: 'Meta de sono',
    };
    const subject = subjects[table] ?? 'Registro';
    return date ? `${subject} de ${date}` : subject;
  },
  noticeBody: {
    edit: 'Houve alterações em dois aparelhos ao mesmo tempo. Ficou a última recebida; confira se está como você quer.',
    delete: 'Houve uma exclusão em um aparelho e uma alteração em outro. A exclusão foi mantida.',
    duplicate:
      'Os dois aparelhos registraram a mesma noite. Ficou o registro mais antigo, e o outro foi excluído.',
  },
  needsSignIn: 'Entre de novo para manter este perfil conectado.',
  needsSignInHint:
    'A sessão deste computador não foi encontrada, por exemplo depois de restaurar um backup.',
  disconnect: 'Desconectar',
  disconnectTitle: 'Desconectar este perfil?',
  disconnectBody:
    'O perfil continua neste computador com todos os registros e para de sincronizar. A sessão da conta é encerrada aqui e nada é apagado na conta.',
  cancel: 'Cancelar',
  dataTitle: 'Seus dados na conta',
  dataBody:
    'Baixe uma cópia de tudo o que a conta guarda no servidor, ou exclua a conta. Excluir a conta não apaga nada deste computador.',
  exportData: 'Exportar dados da conta',
  exporting: 'Exportando…',
  exported: (file: string) => `Dados da conta salvos em “${file}”.`,
  deleteAccount: 'Excluir conta',
  deleteTitle: 'Excluir a sua conta Evully?',
  deleteBody:
    'A conta e todos os dados guardados no servidor serão apagados 30 dias depois da confirmação. Até lá, você pode cancelar entrando na conta de novo. Os perfis deste computador continuam aqui, com todos os registros, e param de sincronizar.',
  deleteExportFirst: 'Se quiser guardar uma cópia, exporte os dados antes.',
  sendDeleteCode: 'Enviar código por e-mail',
  sendingCode: 'Enviando…',
  deleteCodeSent: (email: string) =>
    `Enviamos um código de 6 números para ${email}. Ele vale por 10 minutos.`,
  resendCode: 'Enviar outro código',
  confirmDelete: 'Excluir conta',
  deleting: 'Excluindo…',
  deleteScheduled: (date: string) => `Sua conta será excluída em ${date}`,
  deleteScheduledBody:
    'Os perfis deste computador continuam aqui e não sincronizam mais. Para desistir, entre na conta de novo até essa data e escolha “Cancelar exclusão”.',
  deletionPendingTitle: (date: string | null) =>
    date ? `Sua conta será excluída em ${date}` : 'Sua conta está marcada para exclusão',
  deletionPendingBody:
    'A sincronização fica pausada até lá. Se mudou de ideia, cancele a exclusão: a conta e os dados continuam como estavam.',
  cancelDeletion: 'Cancelar exclusão',
  termsAgree:
    'Li e aceito os Termos de uso e a Política de privacidade, e autorizo o tratamento dos dados de saúde dos perfis que eu conectar.',
  termsRead: 'Ler:',
  termsOfUse: 'Termos de uso',
  privacyPolicy: 'Política de privacidade',
  termsRequired: 'Para criar a conta, aceite os Termos de uso e a Política de privacidade.',
  legalVersion: (date: string) => `Versão de ${date}`,
  close: 'Fechar',
  consentTitle: 'Aceite os termos para sincronizar',
  consentBody:
    'A sincronização está pausada até você aceitar a versão atual dos Termos de uso e da Política de privacidade. Seus dados continuam neste computador.',
  acceptTerms: 'Aceitar e sincronizar',
  acceptingTerms: 'Aceitando…',
  consentRequired: 'Marque a caixa para aceitar.',
  cancellingDeletion: 'Cancelando…',
  errors: {
    'account.invalid_credentials': 'E-mail ou senha incorretos.',
    'account.email_not_verified': 'Confirme o seu e-mail antes de entrar.',
    'account.signup_not_allowed': 'Por enquanto, só e-mails convidados podem criar conta.',
    'account.invalid_code': 'Código incorreto. Confira e tente de novo.',
    'account.code_expired': 'O código expirou ou teve tentativas demais. Peça um novo.',
    'account.invalid_password': 'A senha precisa ter de 10 a 128 caracteres.',
    'account.invalid_email': 'Informe um e-mail válido.',
    'account.rate_limited': 'Muitas tentativas. Espere um minuto e tente de novo.',
    'account.unreachable': 'Não foi possível falar com o servidor. Verifique a internet.',
    'account.session_expired': 'A sessão expirou. Entre de novo.',
    'account.profile_taken': 'Este perfil já está conectado a outra conta.',
    'account.other_account': 'Este perfil está conectado a outra conta. Entre com ela.',
    'account.sync_failed': 'Algo deu errado ao sincronizar. Tente de novo.',
    'account.sync_refused': 'O servidor recusou parte dos dados. Tente de novo mais tarde.',
    'account.profile_not_found': 'Este perfil não foi encontrado na conta.',
    'account.profile_exists': 'Este perfil já está neste computador.',
    'account.device_not_found': 'Este computador saiu da conta. Entre de novo.',
    'account.server_error': 'O servidor não respondeu como esperado. Tente de novo mais tarde.',
    'account.encryption_unavailable':
      'O Windows não conseguiu proteger a sessão neste computador, então ela não foi salva.',
    'account.google_unavailable': 'O login com Google não está disponível nesta versão.',
    'account.google_cancelled': 'O login com Google foi cancelado.',
    'account.google_timeout': 'O login com Google demorou demais. Tente de novo.',
    'account.google_failed': 'Não foi possível entrar com o Google. Tente de novo.',
    'account.google_link_refused':
      'Já existe uma conta com este e-mail. Entre com o e-mail e a senha.',
    'account.not_connected': 'Este perfil não está conectado a uma conta.',
    'account.deletion_pending':
      'A conta está marcada para exclusão. Cancele a exclusão para voltar a sincronizar.',
    'account.deletion_code_wait': 'Espere um minuto para pedir outro código.',
    'account.deletion_code_invalid': 'Código incorreto ou expirado. Confira, ou peça outro código.',
    'account.deletion_not_found': 'Não há exclusão para cancelar.',
    'account.consent_pending':
      'A sincronização está pausada até você aceitar os Termos de uso e a Política de privacidade.',
    'account.consent_outdated': 'Os termos mudaram. Feche e abra o Evully para ver a versão atual.',
  } as Record<string, string>,
  genericError: 'Não foi possível concluir agora. Tente de novo.',
};
