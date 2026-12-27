# Evully — agent guide

Local-first fitness app (Electron + React + TS + SQLite), multi-profile,
growing to web (NestJS API + React SPA/PWA + Next.js site) and native
mobile (Expo). **Current phase: V2.0 (API, accounts and desktop sync), plan in README §29.3; alphas 1–6 (API, accounts, desktop sign-in, sync, Google sign-in, account export and deletion, terms and privacy) done, alpha.7 (deploy on the own VPS in Docker, e-mail, observability, backup) in progress. 1.9.0 released (Coach AI still hidden).**

## Language
- Talk to the user in **Portuguese (pt-BR)**. UI text in pt-BR.
- Code, identifiers, DB, commits, and these agent files in **English**.

## Source of truth (read only what the task needs)
| Doc | Covers |
|---|---|
| README.md | Product spec, roadmap (§4), data rules (§6–§7), V0.1 (§8), later versions (§9–§15), open questions (§33) |
| ARCHITECTURE.md | Layers, dependency rule, module layout, Clean Code rules, decision log (§9) |
| FRONTEND.md | app-core / app-web / ui-native, site, PWA, Expo |
| BACKEND.md | NestJS modules, auth, API conventions, sync protocol |
| DESIGN.md | Tokens, components, layout, accessibility |
| docs/design/DESIGN_IMPLEMENTATION.md | V1.1 visual implementation spec (phases 0–5, acceptance, restrictions); read before any V1.1 design task |
| docs/design/V1.1_VALIDATION.md | Phase 5 validation report: checks, fixes, acceptance criteria, what is not applicable on desktop |
| SECURITY.md | Threat model, Electron/IPC/data rules, per-version checklist |

**README.md has ~2,300 lines. Never read it whole.** Find the section
with `Grep` on `^#{2,4} <n>\.` and read only that range (`offset`/`limit`).
Same for any doc over ~300 lines.

## Workflow
- Every implementation task: run the `/evully-task` skill.
- Any decision or doc change: run the `/evully-docs-sync` skill.
- Only the current version (README §4). Never start a later version or
  phase unasked. Propose files before implementing (README §32.2).

## Non-negotiables (details in ARCHITECTURE.md)
- Business rules only in `packages/domain` (pure TS, no framework, no I/O,
  no `Date.now()`; time comes from the `Clock` port).
- Use cases depend on ports; adapters implement them. No NestJS/Electron/
  React imports in `application/` or `packages/app-core`.
- Every personal-data query filters by `profile_id`; isolation tests required.
- Validation with zod schemas from `packages/contracts`.
- UUID v7 ids; dates `YYYY-MM-DD` local, instants ISO UTC; kg/cm stored.
- Soft delete; never destructive deletes without explicit confirmation.
- No personal or health data in logs. No secrets in the repo.
- Colors only via design tokens; direction colors per README §7.6.
- No medical advice, no AI-computed numbers, no silent changes to user data.

## Conventions
- Conventional Commits; branches `feat/…`, `fix/…`; SemVer `0.1.0` = V0.1.
- Commit/push only when the user asks.
- Record architectural decisions in ARCHITECTURE.md §9 with date and reason.

## Token economy
- Be concise; no recaps of unchanged content; never paste whole files.
- Do not re-read a file you just edited; batch independent tool calls.
- Prefer deterministic scripts over manual checks: `node scripts/check-docs.mjs`.
- Use `Grep`/`Glob` with tight patterns before `Read`; read ranges, not files.
- Do not spawn subagents unless the user asks.
- Keep this file short; detail belongs in the docs above or in skills.

## Commands
| Task | Command |
|---|---|
| Run app (dev, data in `%APPDATA%\Evully-dev`) | `npm run dev` |
| Run app with the hidden Coach shown (README §21.5) | `EVULLY_COACH=1 npm run dev` |
| Run app with the account section and sync, against the local API (add `EVULLY_GOOGLE_CLIENT_ID`/`EVULLY_GOOGLE_CLIENT_SECRET` for Google) | `EVULLY_API_URL=http://127.0.0.1:3000 npm run dev` |
| Demo profile with ~4 months of data in the dev DB (app closed; extend `apps/desktop/seed/demo-seed.ts` with each feature) | `npm run seed` |
| Lint (incl. architecture boundaries and token-only colors) | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Tests (desktop tests run under Electron) | `npm test` |
| API: local PostgreSQL, migrate, run (copy `apps/api/.env.example` to `.env`) | `docker compose up -d`, `npm run api:migrate`, `npm run api:dev` |
| API integration tests (Testcontainers; Docker running) | `npm run api:test` |
| API image (from the repo root) / bundle only | `docker build -f apps/api/Dockerfile -t evully-api .` / `npm run build -w @evully/api` |
| Site (static legal pages, `apps/site`): dev / build to `apps/site/out` | `npm run dev -w @evully/site` / `npm run site:build` |
| API tests without Docker: any PostgreSQL, e.g. `npx pglite-server` | `TEST_DATABASE_URL=postgres://… npm run api:test` |
| End-to-end flows (builds first, Playwright on the real app) | `npm run e2e` |
| Format | `npm run format` / `npm run format:check` |
| Docs references | `npm run docs:check` |
| Copyleft license check | `npm run licenses:check` |
| Build / installer | `npm run build` / `npm run dist` |
| Regenerate tokens.css after editing tokens.json | `npm run build -w @evully/tokens` |

Pin `electron` to an exact version. Keep Vite 7, `@vitejs/plugin-react` 5,
TypeScript 6.0.x until electron-vite / typescript-eslint support newer ones.
