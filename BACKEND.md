# Backend do Evully — API, dados e sincronização

Planejamento do backend do Evully (Fase 2 em diante). Complementa o
[README](README.md) (§29 e §30), a [arquitetura](ARCHITECTURE.md), o
[frontend](FRONTEND.md) e a [segurança](SECURITY.md).

> Nada deste documento é implementado na Fase 1. O desktop já respeita
> os pré-requisitos da §7.1 para que a sincronização seja possível depois.

## 1. Responsabilidades

O backend é a fonte da verdade para contas, assinaturas e dados
sincronizados. Ele atende:

| Cliente | Como usa a API |
|---|---|
| App web / PWA (`apps/web`) | Todas as operações, online, com fila offline simples |
| Apps Android/iOS (`apps/mobile`) | Sincronização de dados locais + operações online (conta, assinatura) |
| Desktop (`apps/desktop`) | Opcional: sincronização quando o usuário conecta uma conta |
| Site (`apps/site`) | Apenas páginas públicas; login redireciona para o app web |
| Provedores externos | Webhooks de pagamento, lojas e e-mail |

## 2. Stack

| Área | Escolha | Observação |
|---|---|---|
| Runtime | Node.js LTS | Mesma linguagem de todo o monorepo |
| Framework | **NestJS** com adaptador **Fastify** | Monólito modular ([ARCHITECTURE.md](ARCHITECTURE.md), §4.2 e §4.3) |
| Validação | **zod** (`nestjs-zod`) com schemas de `packages/contracts` | Sem `class-validator` |
| Banco | **PostgreSQL** 17 em contêiner próprio | VPS em Campinas (SP), §12 |
| Acesso a dados | **Kysely** (`pg`) | Migrations próprias para PostgreSQL |
| Autenticação | **Better Auth** (confirmado em 11/12/2026) | Dados de login no nosso banco |
| Filas e agendamento | **pg-boss** | Sem Redis até a escala exigir |
| Arquivos | Armazenamento compatível com S3 | URLs assinadas |
| E-mail | Provedor transacional (ex.: Resend ou Amazon SES) | — |
| Push | Expo Push (mobile) e Web Push (PWA) | — |
| Logs e métricas | Logger do NestJS em JSON (produção); OpenTelemetry depois | Sem dados pessoais |
| Testes | Vitest, Testcontainers, supertest, k6 | §13 |
| Documentação | OpenAPI gerado dos schemas zod | Publicado apenas em ambientes internos |

## 3. Módulos

Cada módulo tem `application/`, `ports/` e `adapters/`
([ARCHITECTURE.md](ARCHITECTURE.md), §4).

| Módulo | Responsabilidade | Fase |
|---|---|---|
| `accounts` | Contas, famílias, perfis, membros, convites, dispositivos | 2 |
| `auth` | Integração com Better Auth, sessões, tokens, login social | 2 |
| `tracking` | Questionário, configurações de acompanhamento, projetos | 2 |
| `body` | Pesos, medidas, etiquetas, importação CSV | 2 |
| `sync` | Sincronização com desktop e mobile (§7) | 2 |
| `files` | Upload e download de arquivos (fotos, exames) | 2–3 |
| `notifications` | E-mail, push, preferências, lembretes | 2 |
| `billing` | Planos, entitlements, assinaturas, webhooks | 3 |
| `privacy` | Exportação de dados, exclusão de conta, consentimentos | 2 |
| `nutrition`, `training`, `cardio`, `habits`, `sleep` | Conforme o roadmap do desktop | 2+ |
| `coach` | Evully Coach AI (server-side) | 2.x |
| `professionals` | Concessões e área de profissionais | 3 |
| `admin` | Painel interno: suporte, métricas, auditoria | 3 |

## 4. Contas, famílias e autorização

### 4.1 Modelo

```text
Conta (pessoa com login)
  └── membro de ── Família (household)
                      └── Perfis (dados pessoais)
                            └── pesos, medidas, configurações…
```

| Entidade | Regra |
|---|---|
| **Conta** | Uma pessoa com login (e-mail/senha ou social). |
| **Família** | Grupo da casa. Toda conta pertence a pelo menos uma família (criada automaticamente). Recursos compartilhados (lista de compras, marmitas) pertencem à família. |
| **Perfil** | Dados pessoais de uma pessoa. Pertence a uma família e tem uma **conta dona**. |
| **Membro** | Papel da conta na família: `owner` ou `member`. |
| **Concessão** (Fase 3) | Permissão dada pelo dono do perfil a um profissional, com escopo (ex.: só corpo e treino), validade e revogação. |
| **Dispositivo** | Cada instalação (desktop, celular, navegador) registrada para sincronização e push. |

### 4.2 Regras de autorização

- **Dados de um perfil só são acessíveis pela conta dona** e por
  concessões ativas. Estar na mesma família **não** dá acesso a peso,
  medidas, fotos ou ciclo (README §30.2).
- Toda requisição resolve o **ator** (conta + dispositivo) e o conjunto
  de perfis permitidos. Os repositórios exigem esse escopo; não existe
  consulta de dados pessoais sem `profile_id` autorizado.
- Testes de isolamento entre contas e famílias são obrigatórios para
  cada endpoint.
- Defesa adicional com **Row Level Security** do PostgreSQL avaliada
  antes da Fase 3.

## 5. Convenções da API

| Tema | Convenção |
|---|---|
| Estilo | REST + JSON, versão na URL: `/v1/...` |
| Recursos | Aninhados no perfil: `/v1/profiles/{profileId}/weights` |
| Nomes | Caminhos em `kebab-case`; campos JSON em `camelCase` |
| Datas | Data local `YYYY-MM-DD`; instantes ISO 8601 UTC (README §6.2) |
| IDs | UUID v7 gerados pelo cliente ou pelo servidor |
| Paginação | Por cursor (`?limit=50&cursor=…`), aproveitando a ordenação do UUID v7 |
| Filtros | Intervalos de data: `?from=2026-10-01&to=2026-10-31` |
| Idempotência | Header `Idempotency-Key` em todo `POST` que cria dados; obrigatório para a fila offline e webhooks |
| Concorrência | `updatedAt`/versão no corpo; conflito retorna `409` com o estado atual |
| Erros | ProblemDetails (RFC 9457) com `code` estável (ex.: `weight.out_of_range`), igual ao IPC do desktop. Exceção: `/v1/auth/*` responde no formato do Better Auth (`{ code, message }`), que os clientes dele esperam |
| Limites | Rate limiting por IP e por conta; `429` com `Retry-After` |
| Saúde | `GET /health/live` e `GET /health/ready` |
| Documentação | OpenAPI a partir dos schemas zod |

Mudanças incompatíveis exigem nova versão (`/v2`). A versão anterior
permanece por pelo menos 6 meses, porque apps nas lojas demoram a
atualizar.

## 6. Autenticação e conta

| Tema | Plano |
|---|---|
| Métodos | E-mail e senha e Google na V2.0; **Sign in with Apple** na V2.2, com o app de iPhone. Até o lançamento comercial, só e-mails convidados criam conta (`SIGNUP_ALLOWLIST`) |
| Implementação | Better Auth em `/v1/auth/*` (`apps/api/src/modules/auth`), com as tabelas `users`, `sessions`, `auth_accounts`, `verifications` e `rate_limits` criadas pela nossa migration; telemetria desligada |
| Google (V2.0 alpha.6) | Só por **ID token**: o desktop abre o Google no navegador do sistema, recebe o código num endereço `127.0.0.1` (RFC 8252, PKCE, `state` e `nonce`), troca-o pelo ID token e chama `POST /v1/auth/sign-in/social`. A API confere o token com as chaves do Google, a audiência `GOOGLE_CLIENT_ID` e o `nonce`; não guarda segredo do Google, e o redirecionamento pelo navegador fica desligado. Sem `GOOGLE_CLIENT_ID`, o Google fica desligado. Conta com o mesmo e-mail é vinculada quando os dois lados confirmaram o e-mail. No desktop, o cliente "App para computador" vem de `EVULLY_GOOGLE_CLIENT_ID` e `EVULLY_GOOGLE_CLIENT_SECRET` em desenvolvimento; no app instalado, junto com o servidor público (alpha.7) |
| Confirmação e redefinição | Por **código de 6 dígitos** enviado por e-mail (plugin email OTP), não por link: o desktop e os apps não dependem de uma página web até a V2.3 |
| Regra da Apple | Se o app iOS oferecer login social (Google), deve oferecer também Sign in with Apple |
| Web | Sessão em cookie `httpOnly`, `Secure`, `SameSite=Lax`, com proteção CSRF |
| Mobile e desktop | Desktop (V2.0): token de sessão do Better Auth assinado, enviado como `Bearer` (plugin `bearer`, só aceita o token assinado) e guardado criptografado com `safeStorage`, fora do banco e do renderer. Token de acesso curto + *refresh token* rotativo ficam para os apps móveis (V2.2) |
| 2FA | Opcional (TOTP) na Fase 2; recomendado para profissionais na Fase 3 |
| Senha | De 10 a 128 caracteres, sem regras de composição (NIST SP 800-63B); hash scrypt do Better Auth; limite de tentativas; redefinição por código, que encerra as outras sessões |
| Sessões | Lista de dispositivos conectados, com opção de encerrar cada um |
| Exclusão de conta | Disponível no app (exigência da App Store e da LGPD), no módulo `privacy` (V2.0 alpha.6): `POST /v1/account/deletion/code` manda um código de 6 dígitos por e-mail (no máximo um por minuto, vale 10 minutos e 5 tentativas, guardado como HMAC); `POST /v1/account/deletion` com o código marca a exclusão para daqui a **30 dias** e encerra todas as sessões; a exportação é oferecida antes. Na carência, a conta entra normalmente, `GET /v1/me` traz `deletionDueAt`, a sincronização responde `409 account.deletion_pending` e `DELETE /v1/account/deletion` cancela. A exclusão definitiva roda numa tarefa diária (§10) e apaga perfis com seus registros, famílias sem outros membros, sessões, dispositivos, métodos de entrada e a conta. Os dados nos aparelhos não são apagados |
| Termos e privacidade | `POST /v1/account/consents` (V2.0 alpha.6) aceita a versão em vigor (`LEGAL_VERSION` no domínio) dos termos de uso e da política de privacidade, gravando uma linha por documento em `consent_records` (só inserção) e a versão em `users.consent_version`. `GET /v1/me` traz `consentPending`; enquanto a versão em vigor não for aceita, a sincronização responde `409 account.consent_pending`. Outra versão é recusada com `422 account.consent_outdated`. Uma versão nova (como a troca do controlador para a empresa) pede o aceite de novo a todas as contas |
| Exportação | `GET /v1/account/export` (V2.0 alpha.6): JSON com a conta, as famílias, os consentimentos e cada perfil da conta com todos os registros e avisos no formato da sincronização (§7.3); funciona também na carência |

## 7. Sincronização

A sincronização atende o **desktop** e o **app mobile**, que guardam
dados localmente em SQLite.

### 7.1 Pré-requisitos (já atendidos pelo desktop)

- IDs UUID v7 gerados no cliente (sem conflito entre dispositivos).
- `created_at`, `updated_at` e `deleted_at` (soft delete) em todas as
  tabelas sincronizáveis.
- Tabelas de histórico somente com inserção (`tracking_configs`,
  `profile_questionnaires`, `nutrition_targets`, `cardio_targets`,
  `sleep_targets`).

Na Fase 2, a migration `0032` do desktop adiciona `server_version` e
`sync_state` às tabelas sincronizáveis (`SYNC_TABLES` em
`packages/domain`; o que fica só no computador está em
`LOCAL_ONLY_TABLES`). A `0033` cria gatilhos que marcam como `pending`
toda linha sincronizada que o app altera; a escrita da própria
sincronização muda `sync_state` ou `server_version` e não é marcada. Um
gatilho na tabela filha (etiquetas da pesagem, valores da medida) marca a
linha pai. A `0034` faz o mesmo nas tabelas de nutrição, treino, cardio,
hábitos e sono (os itens da refeição salva marcam a refeição) e cria
`sync_notices`, os avisos de sincronização deste computador. Na API, a
`0003` cria os espelhos de corpo e acompanhamento e a `0004` os da rotina.

### 7.2 Conexão de perfis

- Um perfil local passa a sincronizar quando o dono **entra com sua
  conta** e conecta aquele perfil.
- No computador compartilhado, cada perfil é conectado à conta da sua
  dona ou dono; perfis não conectados continuam apenas locais.
- Na primeira conexão, o dispositivo envia o perfil completo (como na
  transferência de perfil, README §14.4) e depois só as alterações.
- Endpoints: `PUT /v1/devices/{id}` registra a instalação;
  `PUT /v1/profiles/{id}/connection` liga o perfil a uma família da conta,
  mantendo o id gerado no aparelho; `GET /v1/profiles` lista os perfis da
  conta, com o nome depois que os dados chegam.
- **Outro aparelho**: "Baixar perfil da conta" entra na conta, lista os
  perfis que ainda não estão nele e baixa um, com o mesmo id, todos os
  registros e a conexão, numa só transação.
- Desconectar apaga a sessão e a conexão neste aparelho e volta os
  registros do perfil para `pending`: uma nova conexão envia tudo de novo
  (sem `baseVersion`, o que não conta como conflito).

### 7.3 Protocolo

```text
Cliente                                   Servidor
  │  POST /v1/sync/push                      │
  │  { deviceId, changes: [                  │
  │     { table, id, op, data, baseVersion } │
  │  ] }  + Idempotency-Key ───────────────▶ │  aplica em transação,
  │                                          │  atribui server_version
  │ ◀─────────── { accepted, conflicts } ─── │
  │                                          │
  │  GET /v1/sync/pull?cursor=…  ──────────▶ │  alterações com
  │ ◀──────────── { changes, nextCursor } ── │  server_version > cursor
```

- `server_version` é uma sequência global e crescente atribuída pelo
  servidor (`sync_version_seq`). O cursor do cliente é a última versão
  recebida, por perfil.
- O envio leva `profileId` e `deviceId`; cada alteração é
  `{ table, baseVersion, data }`, e `data` é a cópia em camelCase da linha
  do desktop, validada por um schema zod por tabela
  (`packages/contracts/src/sync-protocol.ts`), sem `server_version`,
  `sync_state` e a foto do perfil. A pesagem leva `tagIds`, a sessão de
  medidas leva `values` e a refeição salva leva `items`, porque o desktop
  substitui essas linhas filhas a cada edição.
- **Alimentos** não sincronizam como catálogo: o catálogo é do computador,
  sem dono, compartilhado pelos perfis. O registro de refeição e o item de
  refeição salva levam uma cópia do alimento (`food`, `jsonb` no
  servidor); o outro computador cria o alimento que falta com o mesmo id e
  nunca altera um que já exista. Um alimento criado e nunca usado não vai
  para a conta, e editar um alimento não se propaga.
- Exercícios: só os criados no perfil sincronizam; os da biblioteca têm o
  mesmo id em todo computador e não existem no servidor. Exames e Coach
  ficam no computador (README §29.3).
- Os espelhos do servidor só têm chave estrangeira para `profiles`; as
  referências entre registros são ids simples, e o desktop envia os pais
  antes dos filhos (`SYNC_RECORD_TABLES`).
- Envio e recebimento em lotes de até 500 alterações; o desktop também
  limita o corpo a ~800 KB (a API aceita 1 MB). O lote é uma transação: se
  uma alteração falha (referência a registro de outro perfil, por
  exemplo), nada do lote é gravado.
- Os envios de um perfil rodam um de cada vez (trava na linha do perfil),
  então as versões de um perfil são gravadas em ordem e o recebimento
  nunca pula uma.
- O mesmo `Idempotency-Key` do mesmo dispositivo devolve a primeira
  resposta (`sync_receipts`).
- O recebimento traz também `notices`: os conflitos do perfil gravados
  depois do cursor, que usam a mesma sequência de versões.
- O desktop recebe todas as páginas e grava tudo numa transação, com as
  chaves estrangeiras conferidas só no fim. Uma linha com alteração local
  ainda não enviada não é sobrescrita: ela sobe no próximo envio.
- O desktop sincroniza ao conectar, ao abrir (10 s depois), a cada 5
  minutos e no botão "Sincronizar agora"; falhas ficam na conexão como
  código (`account.unreachable`, `account.session_expired`…), e uma sessão
  expirada apaga o token para a tela pedir o login.
- No servidor, cada tabela sincronizada tem espelho com os tipos nativos
  (§8); os dados do perfil ficam em `profile_details`, ao lado de
  `profiles` (que é da conta).
- Exclusões trafegam como `deleted_at` (tombstones), nunca como remoção
  física.

### 7.4 Conflitos

| Tipo de dado | Política |
|---|---|
| Registros novos (pesagens, medidas, refeições) | Sem conflito: cada um tem seu UUID |
| Tabelas de histórico | Sem conflito: somente inserção |
| Edição de um registro existente | Aceita se `baseVersion` for a versão atual. Se o registro mudou no servidor desde então, o servidor aplica **a última alteração recebida** e registra o conflito |
| Exclusão vs. edição | A exclusão vence; a edição descartada fica registrada |
| Configurações do perfil | Última alteração recebida vence |

A política é a função pura `resolveSyncChange` do domínio, usada pela API
e pelo servidor falso dos testes do desktop. Uma edição de versão antiga
ou uma exclusão que derruba uma edição ficam em `sync_conflicts`, com a
versão descartada. Uma edição que chega para um registro já excluído é
recusada, e o dispositivo recebe o estado do servidor.

Registro que deve ser único criado nos dois aparelhos: cada aparelho fica
com o id mais antigo (UUID v7, `keepsOldestRecord`), e os dois convergem.
Vale para a medida escolhida (`profile_measurement_types`) e o ajuste de
carga do exercício (`profile_exercise_settings`), em que a outra linha sai,
e para a noite de sono (`sleep_logs`, uma por data), em que a outra é
excluída (soft delete) e a exclusão sobe para a conta, com aviso.

**Avisos de sincronização.** Cada conflito do servidor chega a todos os
aparelhos do perfil e vira um aviso na seção Conta (o registro, a data e o
que aconteceu), com "Entendi" para dispensar só naquele aparelho. A noite
de sono duplicada gera um aviso no aparelho que resolveu. Os avisos ficam
em `sync_notices`, fora do backup de perfil e da transferência.

### 7.5 Testes

Simulações com vários dispositivos (offline, edições cruzadas,
reconexão, lotes interrompidos) fazem parte da suíte de integração:
`apps/api/tests/sync.test.ts` com dois aparelhos numa conta e o
isolamento entre contas, e `apps/desktop/tests/sync.test.ts` com dois
computadores num servidor em memória que segue a mesma política; um deles
copia todo o histórico do perfil de demonstração e compara as tabelas.

## 8. Dados

| Tema | Plano |
|---|---|
| Esquema | Espelha o do desktop (README §8.3) com `uuid`, `timestamptz` e `date` nativos |
| Decimais | `numeric` com escala fixa (peso `numeric(5,2)`, medidas `numeric(4,1)`) |
| Escopo | Toda tabela pessoal com `profile_id`; tabelas da família com `household_id` |
| Índices | `(profile_id, data)`, `(profile_id, server_version)` para sincronização |
| Migrations | Kysely, versionadas, executadas como etapa do deploy; padrão *expand/contract* para não derrubar versões antigas dos apps |
| Backups | PITR (recuperação para qualquer momento) do provedor; teste de restauração a cada trimestre |
| Retenção | Dados excluídos definitivamente após o período de carência; logs com retenção limitada (§11) |

## 9. Arquivos

- Fotos e documentos em armazenamento compatível com S3, nunca no banco.
- Upload e download por **URLs assinadas de curta duração**; o arquivo
  nunca é público.
- Chaves organizadas por perfil (`profiles/{profileId}/photos/{id}`).
- **Metadados de localização (EXIF/GPS) removidos** de fotos ao receber.
- Criptografia em repouso do provedor; arquivos apagados junto com o
  perfil ou a conta.

## 10. Tarefas em segundo plano

| Tarefa | Exemplo |
|---|---|
| Lembretes | Agendar e enviar push/e-mail conforme preferências (Evully Reminders) |
| E-mails | Verificação, redefinição de senha, resumo semanal |
| Exportações | Gerar o pacote de dados da conta (LGPD) |
| Exclusões | Concluir exclusão de conta após a carência |
| Webhooks | Processar pagamentos e lojas de forma idempotente |
| Outbox | Eventos internos gravados na mesma transação e processados depois (ex.: assinatura alterada → atualizar entitlements) |

Implementadas com **pg-boss**: filas e agendamentos no próprio
PostgreSQL (esquema `pgboss`), com novas tentativas e fila de falhas. A
primeira (V2.0 alpha.6) é `account-purge`, todo dia às 03:00 de Brasília,
com 3 novas tentativas. `JOBS_ENABLED=false` desliga as tarefas no
processo (os testes fazem isso).

## 11. Observabilidade

- Logs estruturados (JSON, uma linha por evento, rotação do Docker) **sem dados pessoais ou de saúde**: apenas
  IDs técnicos, códigos de erro e tempos.
- Rastreamento (OpenTelemetry) das requisições e tarefas.
- Alertas: taxa de erro, latência p95, fila acumulada, falhas de
  webhook, falhas de backup.
- **Trilha de auditoria** em tabela própria: login, alterações de
  conta, concessões, acesso de profissionais, exportações e exclusões.

## 12. Ambientes e deploy

| Ambiente | Uso |
|---|---|
| Local | `docker-compose.yml` na raiz: PostgreSQL desde a 2.0.0-alpha.1; caixa de e-mail de teste (Mailpit) com as contas e armazenamento S3 local quando os arquivos chegarem. Comandos: `docker compose up -d`, `npm run api:migrate`, `npm run api:dev` e `npm run api:test` |
| Homologação | Cópia da produção sem dados reais (`api-hml`, `postgres-hml`, perfil `hml` do compose); usada pelos builds de teste dos apps |
| Produção | VPS própria (Hostinger, Campinas, SP), a mesma do PZ Rank, mas **separada dele**: pilha Docker Compose `evully` em `/opt/evully` ([deploy/compose.yml](deploy/compose.yml)) com rede, volumes, PostgreSQL e Node próprios; o Nginx do servidor só encaminha `api.evully.com.br` para `127.0.0.1:3100` e `api-hml.evully.com.br` para `:3101`, e serve o site em `www.evully.com.br` ([deploy/nginx/evully.conf](deploy/nginx/evully.conf)) |

- Configuração por variáveis de ambiente **validadas com zod** na
  inicialização; segredos em arquivos `*.env` no servidor (modo 600), nunca no
  repositório ([deploy/api.env.example](deploy/api.env.example)).
- Imagem Docker única ([apps/api/Dockerfile](apps/api/Dockerfile)): a API e os
  pacotes do monorepo num arquivo só (esbuild, `npm run build -w @evully/api`),
  Node 22, usuário sem privilégios, sistema de arquivos só de leitura, sem
  capacidades, limites de CPU e memória e porta só em `127.0.0.1`. As migrations
  rodam no serviço `migrate` antes da API subir. API **sem estado**.
- Atrás do Nginx, o IP do cliente vem do `X-Forwarded-For` só quando a conexão
  chega do gateway da rede do compose (`TRUST_PROXY`); sem isso, todos os
  clientes teriam o mesmo IP e o limite por IP não valeria.
- Pipeline: lint → typecheck → testes → build da imagem → migrations →
  deploy gradual → verificação de saúde.
- Metas iniciais: disponibilidade de 99,5%, latência p95 abaixo de
  300 ms, perda máxima de dados de 24 horas (backup diário; 5 minutos com o
  arquivamento contínuo do WAL, depois), recuperação em até 4 horas.
- Backup (decidido em 25/12/2026): no alpha.7, `pg_dump` diário criptografado
  com cópia fora da VPS, teste de restauração e um **número de geração** do
  servidor na sincronização. Uma restauração muda o número, e os aparelhos
  reenviam tudo o que têm e leem de novo do zero, porque o servidor restaurado
  não conhece o que foi sincronizado depois do backup. Antes da 2.0.0, quando
  o cadastro abre para todos, entra o arquivamento contínuo do WAL (perda
  máxima de 5 minutos).
- Destino do backup (27/12/2026): o Google Drive que o servidor já usa pelo
  rclone, numa pasta só do Evully, com os arquivos criptografados na VPS por
  uma chave própria antes de sair; uma cópia por dia, guardada por 30 dias
  (prazo citado na política de privacidade). Ao restaurar, as exclusões de
  conta feitas depois do backup são aplicadas de novo.
- Operação pelo [deploy/evully-vps.sh](deploy/evully-vps.sh), rodado no Git
  Bash a partir da raiz do repositório. Os passos no servidor ficam em
  `deploy/server/`; cada um confere o que fez, volta ao estado anterior se
  algo falhar e confere se o PZ Rank continua no ar:
  1. `setup` (uma vez): instala o Docker pelo repositório oficial e cria
     `/opt/evully` com `api.env`, `api-hml.env`, `postgres.env` e
     `postgres-hml.env` (senhas geradas no servidor, modo 600); falta só
     preencher `SMTP_URL` (Resend) e `SIGNUP_ALLOWLIST` à mão, no servidor;
  2. `nginx`, depois que os registros A de `evully.com.br`, `www`, `api` e
     `api-hml` apontarem para a VPS: certificado Let's Encrypt `evully`
     (renovação pelo `certbot.timer`) e o site do Nginx, com backup e
     `nginx -t`;
  3. `api hml` ou `api prod`: envia o commit atual por git bundle (o
     repositório é privado), monta `evully-api:<commit>` na VPS, roda as
     migrations e sobe a API; se ela não ficar saudável, volta a imagem
     anterior. Produção só aceita o commit de `origin/main`. As migrations
     não voltam, por isso precisam ser compatíveis com a versão anterior;
  4. `site` e `site-rollback`: o build estático vai para
     `/opt/evully/site/releases/<data>`, e `site/current` troca de uma vez
     (ficam as 5 últimas versões);
  5. `status`: contêineres, versões no ar e site atual, só leitura.

## 13. Testes

| Nível | Ferramenta | Cobertura |
|---|---|---|
| Domínio | Vitest (`packages/domain`) | Regras de negócio (já existentes desde a V0.1) |
| Casos de uso | Vitest com implementações falsas dos ports | Fluxos de cada módulo |
| Integração | Testcontainers (PostgreSQL real) + supertest | Endpoints, autorização, isolamento, migrations |
| Sincronização | Simulação de múltiplos dispositivos | §7.5 |
| Contratos | Validação das respostas contra `packages/contracts` | Clientes e API nunca divergem |
| Carga | k6 | Antes do lançamento e de campanhas |

## 14. Segurança e LGPD

As regras da API e o checklist da V2.0 estão no [SECURITY.md](SECURITY.md),
§4. Pontos gerais:

- HTTPS obrigatório, CORS restrito aos domínios do Evully, cabeçalhos de
  segurança, rate limiting e proteção contra força bruta.
- Proteção contra as falhas do OWASP Top 10 e OWASP API Security Top 10.
- **Direitos do titular**: exportação de dados (JSON/CSV), correção,
  exclusão de conta e revogação de consentimentos, todos disponíveis no
  app.
- Registro de consentimentos (`consent_records`) para termos, IA,
  integrações de saúde e comunicações; termos e privacidade desde a V2.0
  alpha.6 (§6).
- Dados sensíveis (saúde, ciclo, exames) com acesso auditado e nunca
  enviados a terceiros sem consentimento explícito.
- Encarregado de dados (DPO) e plano de resposta a incidentes antes do
  lançamento comercial.

## 15. Ordem de entrega

| Versão | Entrega |
|---|---|
| V2.0 | `accounts`, `auth`, `sync` e `privacy` (com exclusão de conta), mais os módulos de todos os dados da Fase 1 (`tracking`, `body`, nutrição, treino, cardio, hábitos e sono) para a sincronização do desktop; `notifications` (e-mail). Exames e Coach fora (README §29.3) |
| V2.1–V2.2 | Sincronização do app mobile (Android, depois iPhone) |
| V2.3 | Suporte ao app web e ao site; push; `coach` |
| V3.0 | `billing` com lojas (RevenueCat) e web |
| V3.x | `professionals`, `admin`, Row Level Security, recursos avançados |

## 16. Questões em aberto

| Questão | Quando |
|---|---|
| E-mail (Resend por SMTP, proposto) e armazenamento de arquivos; hospedagem decidida em 25/12/2026 (VPS, §12) | V2.0 alpha.7 |
| Provedor de pagamento web (Stripe, Asaas ou Mercado Pago) | Antes da V3.0 |
| Row Level Security no PostgreSQL | Antes da Fase 3 |
| Política de conflitos por campo (em vez de por registro) | Se os conflitos forem frequentes no uso real |
