# Segurança do Evully

Este documento descreve o modelo de segurança do Evully e as regras que
todo código deve seguir. Ele complementa a especificação no
[README](README.md).

## 1. Modelo de ameaças (Fase 1 — desktop local)

O Evully é um aplicativo offline que guarda dados pessoais e de saúde no
computador do usuário. As únicas exceções são a busca por atualizações
(§2.8) e, só no perfil que ligar, o Evully Coach (V1.6), que chama a API
da OpenAI a partir do processo main (§2.1). As proteções têm três objetivos:

| Objetivo | Ameaças consideradas |
|---|---|
| **Proteger o computador contra o app** | Conteúdo malicioso obtendo acesso a Node, arquivos ou processos por meio do renderer. |
| **Proteger os dados** | Perda, corrupção, vazamento em logs/backups, mistura entre perfis, arquivos maliciosos na restauração. |
| **Proteger o código e a distribuição** | Instalador ou arquivos do app adulterados; dependências comprometidas; segredos no repositório. |

Fora de escopo na Fase 1:

- **Perfis não são uma barreira de segurança.** Eles separam os dados,
  mas não possuem senha. Quem tem acesso à conta do Windows tem acesso a
  todos os perfis. Um PIN opcional poderá ser avaliado no futuro.
- Ataques de quem já tem controle administrativo da máquina.

## 2. Camadas de proteção

### 2.1 Electron

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- Content Security Policy restrita: apenas recursos locais do app; sem
  `unsafe-eval`; nenhuma origem remota.
- **Evully Coach (V1.6):** o renderer continua sem rede e a CSP não muda.
  Só o processo main chama o provedor, com `net.fetch`, para um endereço
  fixo no código (`https://api.openai.com/v1`), com tempo limite e resposta
  validada por zod. A chave vai só no cabeçalho `Authorization`. Nenhuma
  chamada acontece sem o perfil ter ligado o Coach e aceitado o
  consentimento, e exames de saúde nunca entram no que é enviado
  ([README.md](README.md), §21.5). O contexto do chat é conferido no main
  por um esquema fechado (campos a mais são recusados), cada pergunta
  guarda exatamente o que foi enviado, e a chamada pede `store: false`.
  Até o teste com chave real, o app instalado não oferece o Coach: o main
  recusa ligar e chamar, e `EVULLY_COACH=1` só vale fora do app instalado.
  Numa proposta de meta ou de treino, a IA só escolhe entre opções
  calculadas pelo app, numa resposta estrita conferida por zod no main; nada
  muda sem a pessoa aceitar ou editar. O plano de treino sai com referências
  curtas, sem ids do banco.
- **Relatório para o profissional (V1.8):** o PDF é impresso pelo main numa
  janela escondida, sem preload, sem JavaScript, numa sessão em memória que
  recusa toda requisição que não seja a própria página (`data:`), com CSP
  `default-src 'none'` e só estilo embutido; navegação e janelas negadas. O
  texto da pessoa é escapado. O caminho vem do diálogo nativo, nunca do
  renderer; exames só entram se a pessoa marcar, e só os resultados fora da
  faixa ([README.md](README.md), §21.6).
- Navegação bloqueada (`will-navigate`) e abertura de janelas negada
  (`setWindowOpenHandler`). Links externos, quando existirem, abrem no
  navegador padrão somente após validação da URL.
- DevTools desabilitado no build de produção.
- **Electron Fuses** no build empacotado (os testes usam o binário de
  desenvolvimento, onde `RunAsNode` continua disponível):
  - `RunAsNode` desligado;
  - `EnableNodeOptionsEnvironmentVariable` desligado;
  - `EnableNodeCliInspectArguments` desligado;
  - `EnableEmbeddedAsarIntegrityValidation` ligado;
  - `OnlyLoadAppFromAsar` ligado.
- Electron mantido em versão suportada, com atualização a cada versão do
  Evully.
- **Lembretes (V1.4):** a notificação do Windows mostra só o nome do perfil e
  o assunto, nunca números dos registros (ela aparece sobre outras janelas e
  na tela de bloqueio). Clicar nela guarda a tela pedida no processo main,
  que a janela lê uma vez; nenhuma rota ou caminho vem do renderer. Uma só
  instância por pasta de dados. "Iniciar com o Windows" vem desligado, só o
  app instalado se registra, e o único argumento é `--hidden`.

### 2.2 IPC

- Apenas os canais declarados no mapa tipado (`apps/desktop/src/shared/`).
- Toda entrada é validada com zod no processo main, mesmo que o renderer
  já tenha validado.
- A origem da chamada (`event.senderFrame`) é conferida.
- Não existe canal genérico para executar SQL, ler/gravar arquivos
  arbitrários ou executar comandos.
- Respostas de erro contêm apenas código e mensagem; stack traces ficam
  no log.

### 2.3 Banco de dados e arquivos

- Somente queries parametrizadas via Kysely. É proibido montar SQL
  concatenando valores.
- Toda consulta de dados pessoais filtra por `profile_id` no repositório,
  com testes de isolamento entre perfis.
- Acesso a arquivos restrito ao diretório de dados do app ou a caminhos
  escolhidos pelo usuário em diálogo do sistema.
- Restauração de backup (V0.7): validar `manifest.json`, `sha256`,
  `PRAGMA integrity_check` e versão do schema; o zip só pode conter
  `evully.db` e `manifest.json`, o que rejeita caminhos absolutos ou `..`
  (zip slip). O banco é extraído para a pasta temporária privada do app e
  aberto só para leitura; a tela nunca envia caminhos (README, §14.2).
- Banco danificado (1.0.0-alpha.2): verificado com `PRAGMA quick_check`
  antes de abrir; se falhar, o app sobe só os canais de informação, logs e
  restauração (os outros respondem `app.recovery_mode`) e guarda uma cópia do
  arquivo danificado antes de qualquer troca, sem nunca apagá-lo
  (README, §14.2.1).
- "Abrir pasta de logs" abre só a pasta do log do app, calculada no processo
  principal; a tela não envia caminhos.
- PDF dos exames (V1.5): escolhido no diálogo do sistema e lido no processo
  principal (recusado acima de 10 MB antes da leitura e se não começar com
  `%PDF-`), guardado no banco e nunca interpretado. "Abrir" grava a cópia
  numa subpasta da pasta temporária privada do app, apagada ao iniciar e ao
  fechar; o nome do arquivo perde pastas e caracteres inválidos. Na
  transferência, o PDF em base64 precisa bater com tamanho e `sha256` antes
  da prévia (README, §24.2).
- Backups nunca sobrescrevem arquivos sem confirmação.
- Exportação (V0.7): só o perfil pedido (consultas por `profile_id` ou pelo
  registro pai, com teste de isolamento); o caminho vem do diálogo de salvar
  no processo principal; nos CSVs, texto iniciado por `=`, `+`, `-`, `@`
  ganha `'` na frente contra injeção de fórmulas (README, §14.3).
- Transferência de perfil (V0.7): o zip só pode conter `profile.json` e
  `manifest.json` (nada é extraído para o disco), limite de 200 MB, `sha256`
  conferido. Tabelas e colunas só entram se o próprio banco as reporta
  (`pragma_table_info`), os valores vão como parâmetros, toda linha precisa
  ser do perfil do manifesto e a gravação é uma transação, com backup antes
  de substituir (README, §14.4).
- A única exclusão física é "Apagar perfil definitivamente", que exige
  confirmação digitada e cria backup antes (README, §8.3.1).
- Desenvolvimento usa diretório de dados separado (`Evully-dev`); seed e
  testes nunca tocam nos dados reais. Os testes ponta a ponta indicam uma
  pasta vazia por `EVULLY_DATA_DIR`, que o app instalado ignora
  (`app.isPackaged`); os testes ficam fora do instalador.

### 2.4 Dados em repouso

- V0.1: dados em `%APPDATA%\Evully`, protegidos pelas permissões da conta
  do Windows, sem criptografia própria.
- Evully Health (V1.5, decidido em 26/11/2026): sem criptografia própria do
  banco nesta versão, como o resto dos dados; a área começa desligada em
  cada perfil, os exames ficam fora dos logs e da telemetria e só saem na
  exportação com a opção "Incluir exames de saúde" marcada (o backup e a
  transferência de perfil os levam). O PDF do laudo fica dentro do banco e
  nunca sai na exportação de dados. A criptografia (ex.: SQLCipher, com a
  chave protegida pelo Windows) volta a ser avaliada na Fase 2, quando o
  backup e a transferência puderem ter senha. Fotos de progresso: decidir
  antes de implementá-las ([README.md](README.md), §24).

### 2.5 Segredos

- Nenhum segredo no repositório. Arquivos `.env*` são ignorados pelo git.
- Chaves de API (V1.6) são guardadas com `safeStorage` do Electron e
  nunca chegam ao renderer, ao SQLite em texto puro ou aos logs. Cada
  perfil tem um arquivo cifrado em `%APPDATA%\Evully\secrets`, fora do
  banco: backups e transferências não levam a chave, e a cópia do arquivo
  não abre em outra conta do Windows. O nome do arquivo usa só o UUID do
  perfil, conferido antes de montar o caminho. Sem cifragem disponível, a
  chave não é salva. Apagar o perfil definitivamente apaga o arquivo. A
  chave digitada sai da tela assim que o main a recebe e nenhum canal IPC
  a devolve.

### 2.6 Logs

- Gravados com electron-log em `%APPDATA%\Evully\logs`, com rotação.
- Não registram dados pessoais: nomes, pesos, medidas, exames, notas,
  respostas de questionários e, no futuro, dados de ciclo menstrual.
  Registram apenas eventos, códigos de erro e IDs técnicos.

### 2.7 Dependências (cadeia de suprimentos)

- `package-lock.json` versionado; instalação no CI com `npm ci`.
- Versões fixadas; atualização deliberada e revisada.
- `npm audit` no CI; alertas do Dependabot ativados no GitHub.
- Antes de adicionar um pacote: verificar manutenção, popularidade,
  scripts de instalação e licença.
- Verificação automática de licenças no CI. Licenças copyleft fortes
  (GPL, AGPL, SSPL) são bloqueadas por serem incompatíveis com a licença
  proprietária do Evully.
- Avisos de licença de terceiros mantidos em `THIRD_PARTY_NOTICES`.

### 2.8 Distribuição

- Instalador publicado junto com o hash SHA-256.
- Atualização automática (desde a 0.5.0-alpha.3, README §33):
  - somente via HTTPS, do repositório público só de releases
    `lbcamargo94/evully-releases`; nenhum token no app;
  - o `electron-updater` confere o sha512 do `latest.yml`; além disso, cada
    instalador tem uma **assinatura Ed25519 própria** (`.sig`) sobre
    `evully-update:v1:<versão>:<sha512>`, conferida com a chave pública
    embutida no app. Sem assinatura válida, a atualização não é instalada;
  - a chave privada fica só no computador de quem publica
    (`%USERPROFILE%\.evully\update-signing-key.pem`), fora do repositório,
    com cópia de segurança; perdê-la exige uma instalação manual com chave nova;
  - instala só atualização já baixada e verificada: quando a pessoa pede ou
    ao fechar o app, sempre depois do backup de fechamento; sem downgrade;
  - procura versões só ao abrir e no botão "Verificar atualizações";
  - o renderer só pode pedir "verificar" e "instalar"; nenhuma URL ou
    caminho vem dele; os logs registram só versão e a primeira linha do erro.
- Sem assinatura de código (Authenticode) na Fase 1 (README §33): o
  Windows SmartScreen avisa na primeira instalação; as atualizações seguintes
  são instaladas pelo app só com a assinatura Ed25519 válida. Rever antes da
  Fase 3.

### 2.9 Repositório

- Repositório privado no GitHub.
- Branch `main` protegida quando o plano do GitHub permitir (em
  repositórios privados, regras de proteção exigem plano pago); até lá,
  mudanças relevantes via pull request por disciplina.
- Autenticação em dois fatores obrigatória na conta do titular.

## 3. Checklist por versão

Antes de concluir qualquer versão:

- [ ] Nenhum canal IPC novo sem schema zod e teste.
- [ ] Nenhuma query nova sem filtro de `profile_id` (quando pessoal) e
      sem teste de isolamento.
- [ ] Nenhum dado pessoal em logs.
- [ ] `npm audit` sem vulnerabilidades altas ou críticas sem justificativa.
- [ ] Verificação de licenças aprovada e `THIRD_PARTY_NOTICES` atualizado
      (`npm run notices`; o CI roda `notices:check`).
- [ ] Build de produção com DevTools desligado e fuses aplicados.
- [ ] `npm run lint` aprovado, incluindo as fronteiras de `application/` e
      `ports/` ([ARCHITECTURE.md](ARCHITECTURE.md), §8).
- [ ] `npm run e2e` aprovado; `EVULLY_DATA_DIR` continua ignorado no app
      instalado (§2.3).

## 4. Fase 2 — API e contas (V2.0)

A partir da V2.0 (README §29.3) os dados de um perfil conectado também
ficam no servidor. As regras desta seção valem para `apps/api` e para o
lado do desktop que conversa com ela; as da Fase 1 continuam valendo.

### 4.1 Modelo de ameaças

| Objetivo | Ameaças consideradas |
|---|---|
| **Proteger as contas** | Força bruta e reuso de senha, roubo de sessão ou de token, CSRF, enumeração de e-mails. |
| **Proteger os dados no servidor** | Acesso a dados de outra conta ou de outro perfil (autorização por recurso), injeção, vazamento em logs, respostas de erro ou backups. |
| **Proteger o serviço** | Abuso e excesso de requisições, corpos gigantes, dependências comprometidas, segredos expostos. |

Ficam fora da sincronização na V2.0, e portanto do servidor: exames do
Evully Health e conversas do Coach.

### 4.2 Regras da API

- **Configuração validada na inicialização** (zod): variável inválida
  impede a API de subir, e o erro cita o nome da variável, nunca o valor.
- **Segredos** só em variáveis de ambiente, vindos do cofre do provedor;
  `.env` é ignorado pelo git e `apps/api/.env.example` traz apenas valores
  de desenvolvimento local.
- **Erros** sempre em ProblemDetails com `code` estável; mensagens
  internas, pilhas e URLs de conexão nunca chegam ao cliente. Erros
  inesperados são registrados só pelo nome.
- **Logs** sem dados pessoais ou de saúde (BACKEND.md §11), como no
  desktop (§2.6).
- **Cabeçalhos de segurança** (`@fastify/helmet`) em toda resposta e
  limite de 1 MB no corpo da requisição.
- **CORS** desligado até existir um cliente web (V2.3); depois, restrito
  aos domínios do Evully.
- **SQL** só pelo Kysely, com parâmetros; nada de SQL montado com texto do
  usuário.
- **Autorização por recurso**: toda rota de dados pessoais confere que o
  perfil pertence à conta da sessão, com teste de isolamento entre contas
  (a partir da alpha.2).
- **Contas** (Better Auth, BACKEND.md §6): cadastro só para os e-mails de
  `SIGNUP_ALLOWLIST` até o lançamento comercial; senha de 10 a 128
  caracteres (hash scrypt); confirmação de e-mail e redefinição de senha
  por **código de 6 dígitos**, guardado só como hash, válido por 10
  minutos e com 5 tentativas; redefinir a senha encerra as outras sessões.
  Cadastro com e-mail já usado e pedido de redefinição para e-mail
  desconhecido respondem igual ao caso normal (sem enumeração). Entrada
  sem senha, links por e-mail e troca de e-mail ficam desligados.
- **Login com Google** (alpha.6): o desktop abre o Google no navegador do
  sistema, que volta a um servidor de uma única vez em `127.0.0.1`
  (RFC 8252) com PKCE, `state` e `nonce` aleatórios; o app troca o código
  pelo ID token e o envia à API. A API só aceita ID token (o
  redirecionamento e o callback pelo navegador ficam desligados) e confere
  assinatura RS256 com as chaves do Google, emissor, audiência (o nosso
  client id), validade de até 1 hora e o `nonce`, sempre obrigatório. O
  cadastro pelo Google respeita `SIGNUP_ALLOWLIST`; a vinculação a uma
  conta existente exige o e-mail confirmado dos dois lados. O ID token e o
  código nunca vão ao log, ao renderer ou ao disco; a sessão de uma busca
  em "Baixar perfil da conta" fica só na memória do processo principal,
  por até 10 minutos.
- **Exclusão e exportação da conta** (alpha.6): a exclusão exige a sessão
  e um código de 6 dígitos enviado ao e-mail da conta, gerado com
  aleatoriedade segura e guardado só como HMAC-SHA256 com o segredo da
  API, preso à conta; vale 10 minutos e 5 tentativas, e um novo só sai
  depois de um minuto. Confirmada, todas as sessões acabam na hora, e a
  conta fica 30 dias em carência, sem sincronizar, antes da exclusão
  definitiva em uma transação. O log da tarefa tem só a contagem. A
  exportação devolve apenas dados da própria conta; no desktop, o arquivo
  vai só para onde o usuário escolhe.
- **Termos e consentimento** (alpha.6): o consentimento para os dados de
  saúde é específico e destacado (LGPD art. 11, I), numa caixa nunca
  marcada por padrão, com os textos abertos no próprio app. O servidor
  guarda cada aceite com versão e data, sem apagar o histórico, e não
  sincroniza dados de uma conta sem o aceite da versão em vigor. Os textos
  não publicam CPF, endereço ou telefone (teste em `packages/legal`).
- **Limites de requisições**: 300 por minuto por IP em toda a API; 5 por
  minuto por IP no login (e-mail ou Google) e no cadastro, gravados no banco. O IP vem do
  socket, num cabeçalho que a API sobrescreve; o cliente não consegue
  forjá-lo.
- **Better Auth** sem telemetria; as mensagens dele chegam ao log só a
  partir de aviso e com os e-mails trocados por `[e-mail]`.
- **Ambiente local** (Docker Compose) só em `127.0.0.1`, com senha de
  desenvolvimento que não serve em nenhum outro ambiente.
- **Sessão no desktop**: o token assinado fica criptografado pelo Windows
  (`safeStorage`) fora do banco, só o processo principal o lê, e nunca vai
  ao renderer nem ao log. Sem criptografia disponível, a conexão é
  recusada. Excluir o perfil definitivamente encerra a sessão; a conta só
  aparece em desenvolvimento com `EVULLY_API_URL` (`http` ou `https`).
- **Sincronização**: o envio e o recebimento conferem que o perfil e o
  dispositivo são da conta da sessão; um registro com id de outro perfil
  (`409`) ou uma etiqueta de outro perfil (`422`) é recusado, e o lote
  inteiro volta atrás. O desktop registra falhas só pelo código, nunca com
  os dados. Exames e Coach nunca saem do computador; um aviso de
  sincronização guarda só a tabela, o id, a data e o tipo, sem o conteúdo
  descartado.

### 4.3 Checklist da V2.0

Além do checklist do §3:

- [x] Configuração validada e testes de que variável inválida impede a
      inicialização sem mostrar o valor (alpha.1).
- [x] Senhas com o hash do Better Auth, limite de tentativas e resposta
      igual para e-mail existente ou não (alpha.2).
- [x] Rate limiting por IP, com `429` e `Retry-After` (alpha.2).
- [x] Rate limiting por conta, além do IP: 10 tentativas a cada 15 minutos
      por e-mail no login, no cadastro e nos códigos, guardadas com HMAC do
      e-mail (alpha.7).
- [x] Contêiner da API sem root, só leitura, sem capacidades e com porta só
      em `127.0.0.1`; IP do cliente confiado só do proxy (alpha.7).
- [x] Token do desktop guardado com `safeStorage`, nunca no SQLite em
      texto puro nem no renderer (alpha.3).
- [ ] Testes de isolamento entre contas e entre perfis em toda rota e na
      sincronização (alphas 2 a 5).
- [x] Exclusão de conta com carência e exclusão definitiva por tarefa
      agendada (alpha.6).
- [x] Termos de uso e política de privacidade com aceite registrado por
      versão (alpha.6).
- [ ] Revisão dos termos e da política por um advogado (antes da
      produção, alpha.7). Contato de privacidade e segurança:
      `evullyapp@gmail.com`, até existir um e-mail no domínio `evully.com.br`.
- [x] TLS (Let's Encrypt no Nginx do servidor, HSTS) e segredos só em
      arquivos modo 600 no servidor, gerados lá (alpha.7).
- [ ] Backup diário criptografado fora da VPS, teste de restauração
      (alpha.7) e arquivamento contínuo do WAL (antes da 2.0.0).

## 5. Como reportar uma vulnerabilidade

Não abra issue pública. Envie os detalhes para **evullyapp@gmail.com**.
