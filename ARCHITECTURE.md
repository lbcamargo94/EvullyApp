# Arquitetura do Evully

Como o código do Evully é organizado e quais regras ele deve seguir em
todas as aplicações (desktop, API, web e celular). Complementa a
especificação no [README](README.md), as regras de segurança em
[SECURITY.md](SECURITY.md), o design system em [DESIGN.md](DESIGN.md) e
o planejamento do frontend em [FRONTEND.md](FRONTEND.md) e do backend em
[BACKEND.md](BACKEND.md).

## 1. Visão geral

O Evully usa **Clean Architecture pragmática** organizada como
**monólito modular**, em um **monorepo TypeScript**.

- **Clean Architecture**: as regras de negócio não dependem de framework,
  banco ou interface. As dependências apontam sempre para dentro.
- **Pragmática**: só as camadas e abstrações que trazem benefício real.
  Nada de cerimônia por padrão (§6).
- **Monólito modular**: o código é dividido por módulo de negócio
  (`body`, `tracking`, `accounts`…), e cada módulo tem suas camadas.
- **Monorepo TypeScript**: as regras (`packages/domain`) e os contratos
  (`packages/contracts`) são escritos uma vez e usados por todas as
  aplicações.

## 2. Camadas e regra de dependência

```text
┌──────────────────────────────────────────────────────────┐
│ Frameworks e interface                                   │
│ Electron · React · NestJS · Next.js · SQLite · PostgreSQL│
│  ┌────────────────────────────────────────────────────┐  │
│  │ Adaptadores                                        │  │
│  │ repositórios Kysely · handlers IPC · controllers   │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │ Aplicação                                    │  │  │
│  │  │ casos de uso · ports (interfaces)            │  │  │
│  │  │  ┌────────────────────────────────────────┐  │  │  │
│  │  │  │ Domínio (packages/domain)              │  │  │  │
│  │  │  │ entidades · value objects · regras     │  │  │  │
│  │  │  └────────────────────────────────────────┘  │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
          as dependências apontam sempre para dentro
```

| Camada | Contém | Pode importar | Não pode importar |
|---|---|---|---|
| **Domínio** | Tipos de entidades, value objects (ex.: `WeightKg`), regras e cálculos puros (média de 7 dias, dias do projeto, regras do questionário, direção dos indicadores), erros de domínio | Somente outros arquivos do domínio | Qualquer biblioteca de framework, banco, Node, React, `Date.now()` |
| **Aplicação** | Casos de uso (`RegisterWeight`, `AcceptTrackingProposal`), **ports** (interfaces de repositório, relógio, armazenamento) | Domínio, `packages/contracts` | Kysely, Electron, NestJS, React, Node (`fs`, `path`) |
| **Adaptadores** | Implementações dos ports (repositórios Kysely, relógio do sistema), handlers IPC, controllers HTTP, mapeamento entre linhas do banco e entidades | Aplicação, domínio, contratos, bibliotecas de infraestrutura | Interface (React) |
| **Frameworks e interface** | Bootstrap do Electron/NestJS, composition root, telas React | Tudo que for necessário para montar a aplicação | — |

Regras derivadas:

- O domínio recebe o "agora" como parâmetro. Quem fornece é o port
  `Clock`, implementado no adaptador.
- Casos de uso recebem dependências pelo construtor, sempre como
  interfaces (ports).
- `packages/contracts` (schemas zod) é usado na fronteira: valida entrada
  em IPC, HTTP e formulários. O domínio não depende de zod.

## 3. Onde cada camada vive

| Camada | Desktop (`apps/desktop`) | API (`apps/api`, Fase 2) | Web (`apps/web`, Fase 2) | Mobile (`apps/mobile`, V2.1) |
|---|---|---|---|---|
| Domínio | `packages/domain` | `packages/domain` | `packages/domain` (cálculos de exibição) | `packages/domain` |
| Aplicação | `src/modules/*/application`, `ports` | `src/modules/*/application`, `ports` | — (a regra roda na API) | casos de uso locais para os dados offline |
| Adaptadores | `src/modules/*/adapters` (Kysely + SQLite, handlers IPC) + `IpcEvullyClient` | `src/modules/*/adapters` (Kysely + PostgreSQL, controllers) | `HttpEvullyClient` (`packages/api-client`) | `MobileEvullyClient` (Kysely + `expo-sqlite`, sincronização) |
| Lógica de tela | `packages/app-core` | — | `packages/app-core` | `packages/app-core` |
| Interface | `packages/app-web` + `packages/ui`, montados pelo shell `src/renderer` | — | `packages/app-web` + `packages/ui`, montados pelo shell `apps/web` | telas em `apps/mobile` + `packages/ui-native` |
| Composition root | `src/main/composition-root.ts` (manual) | módulos NestJS (`*.module.ts`) | — |

Quando um caso de uso for idêntico no desktop e na API, ele poderá ser
extraído para um pacote `packages/application`. Na V0.1 os casos de uso
ficam no desktop.

## 4. Estrutura por módulo

### 4.1 Desktop

```text
apps/desktop/src/
  main/                  bootstrap do Electron, janela, composition root,
                         roteador IPC, logs, caminhos, atualização automática,
                         recuperação, bandeja e lembretes (reminders-shell.ts)
  preload/               ponte segura (contextBridge)
  database/              conexão SQLite, migrations, integridade
  shared/                mapa de canais IPC
  modules/               um por área; cada um com application/, ports/, adapters/
    profiles/  tracking/  weights/  measurements/  nutrition/  workouts/
    cardio/  sleep/  habits/  recommendations/  reminders/
    backup/  exports/  imports/  transfer/  settings/  updates/
    shared/              portas comuns (Clock, IdGenerator) e adaptadores do sistema
    weights/             exemplo:
      application/
        register-weight.ts
        manage-tags.ts
      ports/
        weight-repository.ts
      adapters/
        kysely-weight-repository.ts
        weight-ipc-handlers.ts
  renderer/              shell: monta packages/app-web com o IpcEvullyClient
apps/desktop/seed/       perfil de demonstração no banco de desenvolvimento (npm run seed)

packages/domain/src/      regras puras por módulo (weights, reminders, recommendations…)
packages/contracts/src/   schemas zod de entrada e saída, compartilhados

packages/app-core/src/
  features/              hooks, view models e fluxos por módulo (weights, reminders…)
  client.ts              interface EvullyClient (port de dados da interface)
  format/                formatação pt-BR (Intl)

packages/app-web/src/
  app.tsx                rotas (React Router), TanStack Query, perfil atual, tema
  features/              telas web por módulo, desenhando o que o app-core entrega
    shared/              hooks de interface comuns às telas (ex.: useSavedToggle)

packages/ui/, packages/tokens/   componentes e design tokens (DESIGN.md)
```

### 4.2 API (Fase 2)

```text
apps/api/src/
  main.ts
  common/                guards (auth, entitlements), filtros de erro,
                         logging, config
  database/              conexão Kysely + PostgreSQL, migrations
  modules/
    body/
      application/       casos de uso
      ports/             interfaces
      adapters/          repositórios Kysely, controllers
      body.module.ts     registro dos providers no NestJS
```

### 4.3 NestJS sem acoplar as regras

- `@Injectable`, decorators e imports de `@nestjs/*` ficam apenas em
  **adaptadores** e arquivos `*.module.ts`.
- Casos de uso são classes TypeScript comuns. O módulo Nest os registra
  com `useFactory`, e as interfaces são injetadas por tokens:

```ts
// body.module.ts
{
  provide: RegisterWeight,
  useFactory: (repo: WeightRepository, clock: Clock) =>
    new RegisterWeight(repo, clock),
  inject: [WEIGHT_REPOSITORY, CLOCK],
}
```

Assim, o mesmo caso de uso pode ser testado sem NestJS e reaproveitado
no desktop.

## 5. Fluxo de uma operação

Registrar peso no desktop:

```text
WeightForm (React + schema zod de packages/contracts)
  → api.body.registerWeight()               renderer
  → preload → IPC 'body:register-weight'
  → handler IPC valida com o mesmo schema   adapter
  → RegisterWeight.execute()                application
      → regras de packages/domain           (arredonda, valida, define measured_on)
      → WeightRepository.insert()           port
  → KyselyWeightRepository                  adapter → SQLite
  ← { ok: true, data }                      TanStack Query atualiza as telas
```

Na API, o handler IPC é substituído por um controller HTTP e o
repositório SQLite por um repositório PostgreSQL. O caso de uso e o
domínio são os mesmos.

## 6. O que não fazer (excesso de cerimônia)

- Não criar *presenters*, *interactors*, *gateways* e DTOs de entrada e
  saída para cada caso de uso. Um caso de uso é uma classe com
  `execute(input)`; a entrada é o tipo inferido do schema zod.
- Não aplicar DDD tático completo (agregados, eventos de domínio,
  repositório por agregado) em todos os módulos. Usar apenas onde houver
  regra complexa (ex.: sincronização, cobrança).
- Não usar CQRS nem Event Sourcing.
- Não criar interface quando só existe uma implementação e ela não
  precisa ser substituída em testes. Ports são obrigatórios para:
  repositórios, relógio, armazenamento de arquivos, serviços externos.
- Não criar camadas genéricas (`BaseRepository<T>`, `BaseService`) antes
  de existirem pelo menos três casos reais.

## 7. Clean Code — regras do projeto

| Regra | Verificação |
|---|---|
| TypeScript em modo estrito, sem `any` | `tsconfig` (`strict`) + ESLint (`no-explicit-any`) |
| Nomes que revelam intenção; código e banco em inglês, interface em português | Revisão |
| Um caso de uso por arquivo, nomeado pelo verbo (`register-weight.ts`) | Revisão |
| Funções com uma responsabilidade; complexidade limitada | ESLint (`complexity`, `max-depth`) |
| Sem números mágicos: limites e constantes nomeados no domínio (ex.: `MIN_WEIGHT_KG = 20`) | ESLint (`no-magic-numbers` no domínio) + revisão |
| Erros tipados (`ValidationError`, `NotFoundError`, `ConflictError`); nunca `throw` de string nem `null` para indicar falha | Revisão + testes |
| Funções puras no domínio; efeitos colaterais apenas nos adaptadores | Regras de fronteira (§8) |
| Comentários explicam o **porquê**, nunca o quê | Revisão |
| Sem código morto nem comentado | ESLint + revisão |
| Formatação automática | Prettier no CI |
| Testes primeiro nas regras de domínio; todo bug corrigido ganha teste | CI + revisão |

## 8. Verificação automática

A arquitetura é garantida pelo CI, não só pela documentação.

**Fronteiras entre camadas** com a regra `no-restricted-imports` do ESLint,
configurada por pasta em `eslint.config.js`:

| De | Pode importar |
|---|---|
| `packages/domain` | `packages/domain` |
| `packages/contracts` | `packages/contracts`, `zod` |
| `*/application`, `*/ports` | domínio, contratos, ports (sem `zod`, banco, adapters ou `main`; a exportação pode citar os tipos de linha de `database/schema` com `import type`) |
| `*/adapters` | aplicação, ports, domínio, contratos, bibliotecas de infraestrutura |
| `packages/app-core` | contratos, domínio, TanStack Query (sem DOM, `react-dom`, shadcn, React Native, Electron, Node ou `fetch` direto: dados só via `EvullyClient`) |
| `packages/app-web` | `packages/app-core`, `packages/ui`, `packages/tokens`, `packages/legal` |
| `packages/ui-native` | `packages/tokens`, React Native, NativeWind |
| `renderer`, `apps/web` (shells) | `packages/app-web` e a implementação de `EvullyClient` da plataforma |
| `apps/mobile` | `packages/app-core`, `packages/ui-native`, `MobileEvullyClient` |
| `packages/legal` | `packages/domain` (textos como dados, sem React nem HTML) |
| `apps/site` | `packages/ui`, `packages/tokens`, `packages/legal` |
| `packages/ui` | `packages/tokens`, React, Radix, Tailwind |

Exemplos que fazem o CI falhar: importar `kysely` em
`packages/domain`; importar um repositório em um componente React;
importar `@nestjs/common` em um caso de uso; importar `electron` em
`packages/ui`.

**Outros controles no CI:** typecheck estrito, ESLint, Prettier, testes
(com cobertura mínima de 90% em `packages/domain`), verificação de
licenças e `npm audit`.

## 9. Registro de decisões

| Data | Decisão | Motivo |
|---|---|---|
| 06/10/2026 | Desktop em Electron + React + TypeScript | Reaproveitamento na web; afinidade com JS. |
| 06/10/2026 | SQLite com Kysely | Tipado, migrations, mesmo query builder no PostgreSQL. |
| 06/10/2026 | Monorepo TypeScript (npm workspaces) | Regras e componentes compartilhados entre plataformas. |
| 06/10/2026 | Backend NestJS (Fastify) + PostgreSQL | Mesma linguagem; regras compartilhadas; estrutura para crescer. C# descartado para o produto. |
| 06/10/2026 | Site em Next.js (`apps/site`); app web como SPA React + Vite (`apps/web`) | A mesma SPA serve à web e ao desktop. Next.js fica onde SEO importa. |
| 06/10/2026 | Celular: PWA na Fase 2; React Native com Expo na Fase 3 | Experiência nativa, SQLite local, Health e build de iOS sem Mac. Capacitor descartado. |
| 06/10/2026 | Lógica de tela em `packages/app-core`, telas web em `packages/app-web` | Compartilhar a lógica entre web e React Native; só o visual é duplicado. |
| 06/10/2026 | UUID v7 | Ordenado pelo tempo; índices eficientes; sincronização sem conflito. |
| 06/10/2026 | Clean Architecture pragmática + monólito modular | Regras independentes de framework, sem cerimônia excessiva. |
| 06/10/2026 | Licença proprietária | Intenção comercial. |
| 07/10/2026 | Fronteiras com `no-restricted-imports` em vez de `eslint-plugin-boundaries` | Regra nativa do ESLint, sem dependência extra e com mensagem que aponta para este documento. |
| 14/10/2026 | Backups com `VACUUM INTO` + adm-zip (MIT); caminhos escolhidos só por diálogos nativos no processo main | Cópia consistente do banco aberto; o renderer nunca envia caminhos de arquivo (SECURITY.md §2.3). |
| 21/10/2026 | Catálogo de alimentos (`foods`) da casa, sem `profile_id`; refeições, registros, metas e água por perfil | Evita cadastro em dobro entre os perfis do mesmo computador; registros copiam os nutrientes, então editar um alimento não altera o histórico de ninguém (README §6.1, §9.2). |
| 20/10/2026 | Apagar perfil definitivamente só depois de arquivá-lo, com backup `pre-delete` antes; exclusão via `ON DELETE CASCADE` em uma transação | Duas etapas evitam perda por engano; o backup permite desfazer manualmente (README §8.3.1). |
| 20/10/2026 | `THIRD_PARTY_NOTICES` gerado por script (`npm query`) e verificado no CI; enviado como `extraResources` e lido só pelo main | Avisos sempre corretos sem manutenção manual; o renderer não acessa arquivos (SECURITY.md §2.3). |
| 07/10/2026 | `better-sqlite3` 13 sem recompilação para o Electron | Usa Node-API; elimina a necessidade de compilador C++ no Windows e no CI. |
| 06/10/2026 | Padronização do Claude Code: `CLAUDE.md` curto, skills `evully-task` e `evully-docs-sync`, permissões em `.claude/settings.json`, verificação de docs por script | Agente consistente e economia de tokens: regras carregadas sempre são mínimas; o detalhe fica nos docs e nas skills, lidos sob demanda. |

| 27/10/2026 | Atualização automática antecipada: `electron-updater` + repositório público só de releases + assinatura Ed25519 própria verificada antes de instalar | Pedido do usuário para o início do desenvolvimento; o código segue privado sem token no app, e a assinatura cobre a falta de Authenticode ([SECURITY.md](SECURITY.md), §2.8). |
| 09/11/2026 | Restauração de backup aplicada no reinício: o banco validado espera em `restore-pending.db` e substitui o `evully.db` na abertura, antes da conexão | Trocar o arquivo com a conexão aberta arrisca WAL e páginas em cache; no reinício a troca é um `rename`, e as migrations e o backup pré-migração seguem o fluxo normal (README, §14.2). |
| 10/11/2026 | Exportação JSON do perfil = linhas das tabelas (snake_case) com `format`/`formatVersion` e a última migration; o módulo `exports` lista as tabelas do perfil, as filhas e os catálogos, e um teste falha se uma tabela nova não for classificada. `Clock` ganhou `isoToLocal` para as horas locais dos CSVs | O mesmo arquivo serve à transferência de perfil (README, §14.4) sem um segundo formato; o teste impede que um módulo novo fique fora da exportação; a hora local continua vindo só do `Clock`. |
| 10/11/2026 | Importação de perfil com inserts SQL genéricos por tabela, limitados às tabelas do módulo `exports` e às colunas que `pragma_table_info` reporta; substituir = apagar o perfil (cascata) e gravar o arquivo na mesma transação | Um repositório por tabela duplicaria 30 tabelas; a lista de colunas vem do banco, os valores são parâmetros e a cascata existente já define o que pertence ao perfil (README, §14.4). |
| 11/11/2026 | Acessibilidade verificada por ferramenta: `eslint-plugin-jsx-a11y` (recomendado, sem `no-autofocus`) nos `.tsx` e um script de contraste dos tokens em `npm test`; o plugin roda no ESLint 10 por `overrides` de peer dependency. Erros de carregamento aparecem num aviso único no shell, com "Tentar de novo" (`useQueryErrors`); telas com mensagem própria marcam a consulta com `meta.localError` | Regras de acessibilidade que só dependem de revisão se perdem; o plugin ainda não declara o ESLint 10, mas funciona. Um aviso global cobre as ~90 consultas sem repetir tratamento em cada tela. |
| 11/11/2026 | A regra de `*/application` e `*/ports` do §8 passou a ser aplicada no lint do desktop; os schemas do arquivo de transferência foram para `packages/contracts`; a exportação é a única exceção, com `import type` dos tipos de linha de `database/schema` | A tabela do §8 dizia que o CI garantia a fronteira, mas não havia regra para os módulos do desktop. A exportação trata linhas de tabela por definição (decisão de 10/11) e os CSVs dependem dos campos tipados; tipos genéricos tirariam essa checagem. |
| 11/11/2026 | Testes ponta a ponta com Playwright (`_electron`) no app compilado, uma pasta de dados vazia por teste via `EVULLY_DATA_DIR` (só fora do app instalado) e janelas nativas respondidas no processo principal pelo teste; rodam no CI em todo PR | Testam o app real sem tocar nos dados de desenvolvimento nem mudar código de produção para os diálogos; o app instalado continua só com a pasta padrão. Testes de acessibilidade com axe ficaram de fora (licença MPL, barrada pelo `licenses:check`). |
| 14/11/2026 | Controles liga/desliga que gravam sozinhos usam `useOptimistic` do React 19 (`useSavedToggle`): mostram o novo estado na hora, não ficam desativados durante a gravação e voltam ao estado gravado se ela falhar | O controle desativado piscava e perdia o foco do teclado; o hook do React reverte sozinho ao fim da gravação, sem cache otimista manual em cada mutation. |
| 16/11/2026 | Banco danificado abre um modo de recuperação (`main/recovery-root.ts`): sem abrir o banco, o processo principal registra todos os canais, mas só informação, logs e os canais de restauração funcionam; a restauração reaproveita `ListRestorableBackups`/`PrepareRestore` sobre uma `RestoreSource` sem banco e a tela reaproveita o mesmo painel | Os casos de uso de restauração dependiam das configurações gravadas no banco (pasta adicional); separar a origem dos backups deixa o mesmo fluxo validado servir aos dois modos, sem duplicar validação nem tela. |
| 16/11/2026 | Apps Android e iPhone (Expo) antes do app web: V2.0 servidor e sincronização, V2.1 Android na Google Play, V2.2 iPhone, V2.3 PWA e site; substitui "PWA na Fase 2, nativo na Fase 3" (06/10/2026) | O registro diário pelo celular é o maior risco de uso; o app nativo guarda dados no aparelho e funciona sem internet, o que a PWA faz pior no iPhone. Android primeiro pelo custo (taxa única) e pela instalação de testes sem loja. |
| 16/11/2026 | Nova V1.1 de design system antes das demais V1.x (que passam a V1.2–V1.6), com ilustrações SVG próprias nas cores dos tokens | As telas novas e o mobile reaproveitam os mesmos tokens e peças; SVG próprio evita licenças de terceiros e acompanha os temas claro e escuro. |
| 19/11/2026 | V1.2 (Analytics Engine) calcula na hora, com funções puras em `packages/domain/src/analytics`; cada resultado traz método e versão; sem tabela nova. `analytics_snapshots` passa para a V1.3 | Os números saem dos registros, que já ficam no banco; gravar cópias exigiria recalcular a cada edição antiga. A V1.3 precisa congelar os dados que originaram cada recomendação, e é quando a tabela passa a valer |
| 24/11/2026 | V1.3 grava cada sinal em `recommendation_events` com os números que o originaram num JSON validado por zod (`evidence`), a regra e a versão; as decisões ficam em `recommendation_decisions`. `analytics_snapshots` sai do plano. Limites das regras fixos no domínio, versionados | A evidência só faz sentido junto do sinal que ela explica; uma tabela de snapshots separada traria migrations e junções sem consulta que a use. Limites no código mantêm as regras testáveis e reproduzíveis; mudar um limite é uma nova versão |
| 24/11/2026 | Aceitar uma sugestão de acompanhamento (V1.3) grava, numa transação do repositório de recomendações, a medida ligada, um novo `tracking_configs` com `source = recommendation` e a decisão; a migration 0021 recria `tracking_configs` para o novo valor do CHECK, sem perder linhas. Canal próprio `recommendations:accept`, só para essa regra | A origem fica no próprio registro de configuração, como as outras (§7.5), sem depender da tabela de decisões; a transação única evita uma medida ligada sem decisão. SQLite não altera CHECK sem recriar a tabela, e nenhuma tabela referencia `tracking_configs` |
| 24/11/2026 | Lembretes da V1.4: a regra de quando avisar é uma função pura no domínio (`dueReminders`); o processo main verifica a cada minuto e mostra pela porta `Notifier` (adaptador: `Notification` do Electron). `notification_preferences` e `notification_events` sem CHECK em `event_type` e `channel`, validados por zod; um índice único garante um aviso por tipo, perfil e dia. Bandeja e "iniciar com o Windows" ficam no main (`reminders-shell.ts`), fora de `application/` | Os próximos alphas e a Fase 2 (Google Agenda, push) acrescentam tipos e canais; com CHECK, cada um exigiria recriar a tabela, como na migration 0021. A regra pura fica testável sem Electron, e o índice único impede aviso repetido mesmo com duas verificações ao mesmo tempo |
| 25/11/2026 | Os lembretes dos alphas 2 e 3 (dieta, água, hábitos, sono, resumo semanal, registros pendentes) leem o estado do dia pelos repositórios que já existem, montado em `ReminderFacts`; a regra continua só em `dueReminders`. Tipos semanais em `WEEKLY_REMINDER_TYPES`. Pendências de alimentação e hábitos só contam para quem os registrou nos 7 dias anteriores | Nenhuma porta ou migration nova; um único lugar decide quando avisar. Sem o histórico recente, avisar sobre dieta ou hábitos inventaria um uso que a pessoa não tem (README §25) |
| 26/11/2026 | Evully Health (V1.5) sem criptografia própria do banco; a faixa de referência fica em cada resultado (`health_exam_results`), sem tabela `health_reference_ranges`; o catálogo de marcadores é código fixo no domínio; a marca em relação à faixa (`resultFlag`) é calculada na leitura. Resultados levam `profile_id` além de `exam_id`. A exportação de dados só inclui os exames com `includeHealth`; backup e transferência sempre os levam | SQLCipher prenderia o backup e a transferência à chave de um PC ou exigiria senha, mudança maior que cabe melhor na Fase 2 com as contas. Uma faixa global contrariaria o §24.2 (cada laboratório tem a sua). Gravar a marca criaria um número derivado que poderia divergir dos dados. `profile_id` nos resultados mantém o filtro por perfil em toda consulta (§6.1) |
| 26/11/2026 | O PDF do laudo (V1.5 alpha.3) fica numa coluna BLOB de `health_documents`, não numa pasta; na transferência viaja em base64 e é conferido (PDF, tamanho, `sha256`) por `TransferRepository.checkDocuments` antes da prévia; a exportação de dados nunca o leva. O sha256 é calculado no adaptador (porta `HealthDocumentFiles`), porque `application/` não usa `node:crypto` | O backup continua com só `evully.db` e `manifest.json` no zip, sem rever a proteção contra zip slip nem a restauração; o limite de 10 MB por PDF mantém o banco e o `profile.json` (limite de 200 MB) num tamanho razoável |
| 30/11/2026 | Evully Coach chat (V1.6 alpha.2): o contexto é montado no renderer por `buildCoachContext` (domínio), a partir dos mesmos dados de "Comparar períodos" (`stats/use-stats-data.ts`), e o main o confere de novo com `coachContextSchema` (objetos `strict`) antes de chamar `POST /v1/responses` (`store: false`). Conversas em `coach_conversations` e `coach_messages` (migration 0026), entre as tabelas do perfil: a transferência as leva e a exportação de dados as esvazia. | Montar o contexto no main repetiria a junção de umas dez consultas que a tela de estatísticas já faz; com o esquema fechado no main, nada fora dele sai (exames não têm campo) e "ver o que foi enviado" mostra o que foi validado e enviado. |
| 30/11/2026 | Evully Coach escondido até o teste com chave real: `coachAvailable()` (`main/features.ts`) chega ao módulo `coach` como `available`; sem ele, as configurações dizem `available: false`, a interface tira a aba, a tela e o item do menu, e ligar ou chamar é recusado com `coach.unavailable`. `COACH_RELEASED` libera para todos; fora do app instalado, `EVULLY_COACH=1` mostra para o desenvolvimento e o e2e. | O teste com uma chave real ficou para o fim do projeto; esconder no main, e não só na interface, garante que nenhum perfil (nem um vindo de uma transferência) chame a OpenAI antes disso, e o código continua testado com o provedor falso. |
| 30/11/2026 | Resumos do Coach (V1.6 alpha.3): o resumo semanal ou mensal é uma conversa com `kind = 'summary'` (coluna nova em `coach_conversations`, migration 0027), criada por `RequestCoachSummary`, que divide com `SendCoachMessage` o mesmo caminho (`exchange`: conferir o contexto, chamar, registrar o uso, guardar). As instruções têm versão própria (`coach.summary@1`), montadas sobre as mesmas regras do chat. | Numa tabela à parte, o resumo precisaria repetir "ver o que foi enviado", apagar com confirmação, exportação e transferência; como conversa, ganha tudo isso e ainda aceita perguntas depois. |
| 01/12/2026 | Propostas de meta do Coach (V1.6 alpha.4): o domínio calcula as opções (`coachTargetOptions`: passos de calorias e proteína por kg do peso médio) e o formato estrito da resposta (`coachProposalFormat`, `json_schema` com `enum` dos ids); o provedor pede saída estruturada da Responses API; `RequestCoachProposal` usa o mesmo `exchange` do chat e grava `coach_proposals` (migration 0028). `DecideCoachProposal` aceita, edita ou rejeita uma vez só; aceitar grava a meta pelas regras de §9.6 com `source = 'coach'`. As propostas de treino ficam para a alpha.5. | A regra "a IA não calcula números" (§22) continua: a IA só escolhe entre valores do app e explica. Com `enum` no esquema e a escolha conferida de novo no main, uma resposta inventada não vira meta. Dividir treino e nutrição mantém cada entrega pequena. |
| 01/12/2026 | Propostas de treino do Coach (V1.6 alpha.5): o domínio calcula as opções de cada exercício de um plano (`coachWorkoutOptions`: séries ±1, faixas de repetições fixas, trocas do mesmo grupo na biblioteca) e confere a escolha (`pickCoachWorkout`). Sem migration: as propostas de treino ficam em `coach_proposals` com `kind = 'workout_plan'` e o id do plano em `base_target_id`, num repositório próprio que filtra pelo tipo (o de metas passou a filtrar `nutrition_target`). Canais próprios (`coach:propose-workout`, `coach:workout-proposals`, `coach:decide-workout`). Aceitar usa `normalizePrescription` e um método novo do repositório de planos, `replacePlanExercise`. | Mesma regra de §22: a IA só escolhe ids e explica. Reaproveitar a tabela evita trocar uma coluna obrigatória já publicada; o nome `base_target_id` fica genérico ("registro de base"). Canais separados deixam os tipos das propostas de meta como estavam. |
| 01/12/2026 | Roadmap V1.7 a V1.9 antes do servidor: V1.7 gráficos claros (README §20.3), V1.8 Evully Coach local sem IA, com relatório para o profissional (§21.6), V1.9 Composição Nutricional com base de referência TACO (§9.10). | O objetivo é ajudar a pessoa e o profissional a entender os registros com menos trabalho. Gráficos primeiro porque o Coach e o relatório os usam; um Coach por regras roda sem internet, sem custo e sem inventar números; a base nutricional vem por último e alimenta o Coach. |
| 02/12/2026 | Coach local (V1.8 alpha.1): o check-in da semana é uma função pura do domínio (`coachCheckIn`, regras `coach.checkin@1`) sobre o mesmo contexto que a IA recebe, gravado como conversa `checkin` pelo use case `RequestCoachCheckIn`, sem consentimento, chave, rede nem registro de uso. A tela Coach fica sempre no menu; a parte de IA continua atrás de `COACH_RELEASED` e do consentimento. | Reaproveitar contexto, conversas e "ver o que foi enviado" da V1.6 sem migration; o Coach útil para todos sem depender de assinatura externa (README §21.6). |
| 02/12/2026 | Coach local (V1.8 alpha.2): perguntas prontas como regras puras do domínio (`coachQuestionAnswer`, `coach.questions@1`), uma por módulo sobre 30 dias, gravadas como conversa `question` pelo use case `AskCoachQuestion`, que compartilha a gravação com o check-in. "Por que este número?": `packages/app-core/features/explain` reúne os dados usados por cada número (funções puras testadas) e `packages/app-web/features/explain` monta o texto e o diálogo. | Respostas reproduzíveis e auditáveis sem IA; o app-core continua sem texto de interface e a explicação nunca recalcula o número de outro jeito (README §21.6). |
| 03/12/2026 | Coach local (V1.8 alpha.3): propostas por regra como funções puras do domínio (`coachTargetRule`, `coachWorkoutRule`) que escolhem ids entre as mesmas opções da IA (`coachTargetOptions`, `coachWorkoutOptions`) e passam por `pickCoachTarget`/`pickCoachWorkout`. Os use cases `ProposeLocalTarget` e `ProposeLocalWorkout` leem pesagens, projeto, alimentação e sessões (novas portas no `CoachDeps`) e gravam nas mesmas tabelas de propostas, com `promptVersion` da regra; decidir uma proposta de regra exige só o perfil, a da IA continua exigindo o Coach ligado. | Um só caminho de decisão e de histórico para IA e regras, sem migration; as regras reproduzíveis e testadas no domínio (README §21.6). |
| 03/12/2026 | Relatório para o profissional (V1.8 alpha.4): o domínio monta o modelo (`buildCoachReport`, `coach.report@1`) a partir do contexto conferido por zod, das perguntas e, se marcados, dos exames; a porta `CoachReportFiles` recebe o modelo; o adaptador gera o HTML (`report-html.ts`, cores dos tokens, texto escapado) e o main imprime com `printToPDF` numa janela escondida, sem JavaScript, numa sessão que recusa toda requisição. Nova tabela `coach_consult_questions` (migration 0029). | PDF sem dependência nova e sem rede; o use case testável com um adaptador em memória; o mesmo motor de "Comparar períodos" que o resto do app (README §21.6, SECURITY §2.1). |
| 04/12/2026 | Composição Nutricional (V1.9 alpha.1): a TACO vem como JSON gerado por `scripts/build-taco.mjs` a partir da planilha oficial e embutido no main (`nutrition/adapters/reference/taco-4.json`, fora do Prettier), atrás da porta `NutritionReferenceSource`. O domínio define os nutrientes, o estado de cada valor (número, `trace`, `not_applicable`, `null`) e a busca; o renderer recebe a tabela inteira uma vez (`nutrition-reference:dataset`) e busca no computador. Sem tabela no banco. | A base é só leitura, igual para todos os perfis e muda só com o app; fora do banco, o backup e a transferência não a levam (README §9.10). Busca local sem uma chamada por tecla; o script confere colunas, contagem e correções, então uma planilha diferente falha em vez de gerar dados errados. |
| 07/12/2026 | "Usar este alimento" (V1.9 alpha.2): a migration `0030_food_reference` põe `reference_source` e `reference_code` em `foods`, com índice **comum** em (fonte, código). O caso de uso `UseReferenceFood` devolve o item ativo mais antigo daquele alimento ou cria um novo; `UpdateFood` recusa mudar quantidade, nutrientes e fonte de um item da TACO (`food.reference_locked`). | A transferência grava os alimentos com `ON CONFLICT DO NOTHING`: com índice único, o alimento de outra instalação seria descartado e os registros que apontam para ele quebrariam a importação. A regra de não duplicar fica no caso de uso; travar os valores mantém a fonte verdadeira. |
| 08/12/2026 | Micronutrientes nos registros (V1.9 alpha.3): `foods.micronutrients` (JSON, migration `0031`) guarda os sete micronutrientes em destaque de um item da TACO; o registro os copia em `food_snapshot` (sem coluna nova em `food_logs`). O domínio escala pela quantidade e soma o consumido (`micronutrientTotals`, com `missing` por nutriente); `dailyConsumed` passa a ler os registros consumidos e somar em TypeScript, e o histórico e o contexto do Coach levam os totais e as médias (`micronutrientAverages`). | A cópia no registro mantém o passado igual quando o item muda, como os macros (README §9.4). Somar no código, e não em SQL, preserva os estados (traço, sem dado) e conta o que falta, para marcar o total como incompleto em vez de tratar a falta como zero. |
| 11/12/2026 | V2.0 em sete alphas (README §29.3): servidor local primeiro (alphas 1–5 sem serviço externo), provedores só na alpha.7; Better Auth confirmado; exames e Coach fora da sincronização; Sign in with Apple na V2.2 | Avançar sem custo nem conta em provedor até o protocolo estar testado; dados de saúde sensíveis ficam no computador até decisão própria; a Apple só exige o login dela no app de iPhone |
| 22/12/2026 | Conta no desktop (V2.0 alpha.3): o desktop usa o token de sessão assinado do Better Auth como `Bearer` (plugin `bearer` com assinatura obrigatória) em vez de token curto + *refresh*, que fica para os apps móveis (V2.2); o token fica em `EncryptedFileStore` (`safeStorage`), o mesmo cofre da chave do Coach, nunca no SQLite nem no renderer. As tabelas sincronizáveis ganham `server_version` e `sync_state` (migration `0032`), com as listas `SYNC_TABLES` e `LOCAL_ONLY_TABLES` no domínio; a conta só aparece com `EVULLY_API_URL` em desenvolvimento. | O desktop guarda o token num cofre do sistema e não precisa de renovação silenciosa; um único lugar decide o que sincroniza e o que fica no computador. |
| 22/12/2026 | Sincronização de corpo e acompanhamento (V2.0 alpha.4): gatilhos SQLite (migration `0033`) marcam como `pending` as linhas que o app altera, sem mudar os repositórios; pesagem e sessão de medidas viajam com as linhas filhas (`tagIds`, `values`); o servidor espelha as tabelas com tipos nativos e um adaptador genérico por nome de tabela; a política de conflito é a função pura `resolveSyncChange` do domínio; envios de um perfil serializados por trava na linha do perfil; o desktop aplica tudo o que recebeu numa transação com chaves estrangeiras adiadas; a foto do perfil não sincroniza. | Nenhum repositório precisa saber de sincronização; a mesma regra roda na API e nos testes; com envios em ordem, o cursor por versão nunca pula alterações; registros que dependem de outros chegam completos mesmo quando a ordem das versões não acompanha a das tabelas. |
| 25/12/2026 | Hospedagem (V2.0 alpha.7): a VPS própria em Campinas (SP), a mesma do PZ Rank, com o Evully numa pilha Docker Compose separada (rede, volumes, PostgreSQL 17 e Node 22 próprios, homologação no perfil `hml`); a API vai num arquivo só com esbuild; logs em JSON do logger do NestJS no lugar do pino | Sem custo extra de infraestrutura e com dados no Brasil; os contêineres isolam o Evully do PZ Rank (dados de saúde, Node 20 lá, Node 22 aqui) e facilitam mudar de servidor depois. Perde-se o PITR gerenciado: backup diário primeiro, WAL contínuo depois. |
| 25/12/2026 | Exceção na checagem de licenças para `@img/sharp-*` (binários LGPL do `sharp`, dependência opcional do Next.js para `next/image`), válida só enquanto o `apps/site` não usar `next/image`; `scripts/check-licenses.mjs` falha se usar | O site é HTML estático: o `sharp` fica só na máquina de build, sem rodar nem ser distribuído. Remover o pacote com `overrides` mexeria na árvore do Next e poderia quebrar em atualizações. |
| 27/12/2026 | Deploy na VPS (V2.0 alpha.7): `deploy/evully-vps.sh` envia o código por git bundle e roda scripts em `deploy/server/` com checagem e volta automática; a imagem da API é montada na própria VPS e marcada com o commit; o site estático troca por link simbólico; o site principal é `www.evully.com.br`, com o domínio sem www redirecionando; o backup vai criptografado para o Google Drive pelo rclone já instalado, por 30 dias | Sem registro de imagens nem CI com acesso ao servidor: nenhuma credencial da VPS sai do computador do dono. A troca por commit permite voltar rápido. O Drive já funciona no servidor e não custa nada; a criptografia antes do envio impede o Google de ler os dados. |
| 24/12/2026 | Termos e privacidade (V2.0 alpha.6): textos em `packages/legal` como dados, usados pelo site (`apps/site`, Next.js com exportação estática) e pelo desktop; `LEGAL_VERSION` no domínio; aceite por `POST /v1/account/consents`, histórico em `consent_records` e versão aceita em `users.consent_version`, lida com a sessão; sincronização recusada sem o aceite da versão em vigor. Controlador: Lucas Bueno de Camargo, pessoa física, até a empresa existir | Um só texto para todos os lugares, legível sem internet; a sessão já traz a versão aceita, sem consulta a mais; uma versão nova (a empresa em 2027) pede o aceite de novo, sem migração. |
| 24/12/2026 | Exclusão e exportação da conta (V2.0 alpha.6): novo módulo `privacy` na API, com portas `PrivacyRepository`, `SecretCodes` e `Mailer`. A data da exclusão fica em `users.deletion_due_at`, lida pelo Better Auth como campo extra (`input: false`) e levada ao `Actor`, então a sincronização recusa sem outra consulta. Só push e pull ficam bloqueados na carência: entrar, registrar o aparelho e conectar o perfil continuam, para o usuário chegar ao "Cancelar exclusão". A exportação reaproveita `SyncStore.changesSince`. A exclusão definitiva é a primeira tarefa do pg-boss (`account-purge`, diária). No desktop, confirmar a exclusão desconecta todos os perfis da conta neste computador, sem apagar nada local | Um código por e-mail confirma quem pede, também para quem entra só com Google; a carência atende à LGPD e à App Store sem perder dados por engano; o campo na sessão evita uma consulta por requisição; o formato da sincronização já cobre todos os registros |
| 24/12/2026 | Login com Google (V2.0 alpha.6): o desktop faz o fluxo de app instalado (RFC 8252: navegador do sistema, servidor de uma vez em `127.0.0.1`, PKCE, `state`, `nonce`) e envia só o ID token à API (`/v1/auth/sign-in/social`), que o confere com `jose` (chaves do Google, audiência, `nonce` obrigatório). O callback do Better Auth pelo navegador fica desligado. Na busca de "Baixar perfil da conta", a sessão do Google espera o download na memória do processo principal por até 10 minutos. | Não há página web até a V2.3 para receber o retorno do Google; o segredo do cliente "App para computador" não é confidencial para o Google, e a API não precisa de segredo nenhum. Conferir o `nonce` sempre impede reaproveitar um ID token de outro app ou de outra tentativa. Guardar a sessão da busca evita abrir o navegador duas vezes. |
| 23/12/2026 | Sincronização da rotina (V2.0 alpha.5): nutrição, treino, cardio, hábitos e sono usam o mesmo protocolo e os mesmos caminhos genéricos da alpha.4 (`SYNC_RECORD_TABLES`, pais antes dos filhos). O catálogo de alimentos não sincroniza: o registro de refeição e o item da refeição salva levam uma cópia do alimento, e o outro computador cria o que falta, sem alterar o que existe. Os espelhos do servidor (migration `0004`) só referenciam `profiles`. Conflitos ganham versão da mesma sequência e chegam no recebimento como `notices`; o desktop guarda os avisos em `sync_notices` (migration `0034`), mostrados na seção Conta para todos os aparelhos, cada um dispensando o seu. Registros únicos criados em dois aparelhos ficam com o id mais antigo (`keepsOldestRecord`); a noite de sono duplicada é excluída com aviso. | Alimentos são do computador e compartilhados pelos perfis: sincronizá-los como catálogo exigiria estado por perfil para cada alimento; a cópia no registro segue a regra da transferência de perfil. Sem chaves estrangeiras entre registros no servidor, um registro inválido do desktop não trava o envio dos outros. Avisar todos os aparelhos dispensa guardar no servidor quem leu o quê. |
| 18/12/2026 | Contas da API (V2.0 alpha.2): Better Auth montado em `/v1/auth/*` no próprio formato dele, tabelas criadas pela nossa migration (nomes em snake_case mapeados na configuração, IDs UUID v7 pela porta `IdGenerator`); confirmação e redefinição por código de 6 dígitos (email OTP), não por link; cadastro só por lista de convidados; a família é criada pelo gancho de criação de usuário e de novo, se faltar, em `GET /v1/me` | A migration revisada mantém o esquema sob controle e o Better Auth confere o esquema ao iniciar; códigos funcionam no desktop e no celular sem página web até a V2.3; a lista evita contas de estranhos quando a API for publicada; o gancho roda fora da transação do cadastro, então a criação é idempotente e serializada por conta |
| 27/11/2026 | Evully Coach (V1.6 alpha.1): módulo `coach` com as portas `AIProvider`, `CoachSecretStore` e `CoachUsageRepository`. O `OpenAIProvider` usa HTTP direto (`net.fetch` injetado), sem o SDK da OpenAI; a chave fica num arquivo por perfil cifrado com `safeStorage`, fora do SQLite; `ai_usage_logs` (migration 0025) entra na exportação e na transferência como as outras tabelas do perfil. Sem tabela de preços no código. | Sem dependência nova nem SDK fora do domínio; testável com `fetch` falso. Fora do banco, a chave não viaja em backups e transferências, onde de toda forma não abriria (DPAPI é por conta do Windows). Os preços mudam com frequência, e uma tabela fixa ficaria errada sem aviso. |

Novas decisões arquiteturais são adicionadas a esta tabela com data e
motivo.
