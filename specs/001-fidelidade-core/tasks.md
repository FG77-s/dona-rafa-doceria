---
description: "Task list for Dona Rafa loyalty system feature 001"
---

# Tasks: Fidelidade-Core

**Input**: Design docs from `/specs/001-fidelidade-core/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/
**Tests**: Optional — include if requested in spec.md

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel
- **[Story]**: User story (US1, US2...)
- Include exact file paths

## Path Conventions
- Single project: `src/`, `tests/` at root
- Web app: `backend/src/`, `frontend/src/`

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Create project structure per implementation plan
- [x] T002 Initialize Node.js project with dependencies (React, Vite, TS)
- [x] T003 Configure linting and formatting tools (prettier + tsc as lint substitute; TS 7.1.2 breaks typescript-eslint) — `prettier --check` OK, `tsc --noEmit` OK

## Phase 2: Foundational (Blocking Prerequisites) ⚠️ CRITICAL

- [x] T004 Setup database schema and migration framework (PostgreSQL via Supabase) — `supabase init` + 4 migrations em `supabase/migrations/`
- [x] T005 Implement authentication/authorization framework (Supabase Auth + JWT) — `administrators` + `is_admin()` prontos no banco; `src/lib/auth.ts`, `src/pages/LoginPage.tsx`, `src/lib/router.ts`, rotas `/login` e `/admin` no frontend — `typecheck` OK, `test` 10/10 OK
- [x] T006 Setup API routing and middleware structure — RPCs no banco prontas (contrato em `contracts/rpc-functions.md`); Edge Functions `register-purchase`, `issue-card` e `wallet-webhook` concluídas em `supabase/functions/` com rate limit por IP; credenciais de servidor nunca vazam para o frontend
- [x] T007 Create base models/entities (customers, loyalty_cards, purchases, rewards, redemptions, administrators) + `audit_log`, `wallet_passes`, `loyalty_rules`
- [x] T008 Configure error handling and logging infrastructure — erros com SQLSTATE + `audit_log` append-only
- [x] T009 Setup environment configuration management (.env, secrets) — `.env.example` + `app.settings.encryption_key` no deploy; script `scripts/setup-encryption-key.mjs` gera a chave e aplica via `npm run encryption:setup [--apply]`; validação real: chave gerada com sucesso e script testado

## Validação local (harness)

- [x] V001 Harness PGlite com pgcrypto emulando Supabase (`scripts/validate-db.mjs`)
- [x] V002 `npm run db:validate` — 24/24 cenários (cadastro, CPF, idempotência, saldo, RLS, auditoria, rotação de QR, cancelamento)

## Phase 3: User Story 1 - Cadastro de Cliente (Priority: P1) 🎯 MVP

### US1: Cadastro de cliente com dados pessoais
- [x] US1-1 [P] Create client registration form with validation (nome, CPF, email, celular, CEP) — `src/pages/RegisterPage.tsx` — `typecheck` OK, `build` OK
- [x] US1-2 [P] Validate CPF format using algorithm — `private.is_valid_cpf` (dígitos verificadores) + `register_customer` — banco 24/24 OK, `test` 10/10 OK
- [x] US1-3 [P] Store personal data encrypted at rest (pgcrypto) — `cpf_enc`/`email_enc`/`phone_enc` + `*_hash` HMAC — banco 24/24 OK
- [x] US1-4 [P] Display validation errors clearly — `src/pages/RegisterPage.tsx` exibe erros em PT por campo — `typecheck` OK, `build` OK
- [x] US1-5 [P] Test independent: can register valid data → record created; invalid CPF → error shown — cenários no `npm run db:validate` (24/24)

### US2: Emissão de cartão de fidelidade em carteiras digitais
- [x] US2-1 [P] Integrate Google Wallet API (LoyaltyClass, LoyaltyObject)
- [x] US2-2 [P] Generate Apple PassKit pass (Pass Type ID, .pkpass)
- [x] US2-3 [P] Issue card to both wallet platforms on request
- [x] US2-4 [P] Handle missing wallet account gracefully

### US3: Registro de compra via QR Code
- [x] US3-1 [P] Implement QR code scanner (camera API) — `src/components/QrScanner.tsx` (BarcodeDetector + fallback entrada manual UUID), integrado a `src/pages/AdminPage.tsx` — `typecheck` OK, `build` OK, `prettier` OK
- [x] US3-2 [P] Map QR code to purchase transaction — `src/lib/api.ts` (`registerPurchase` → RPC `admin_register_purchase`), `src/pages/AdminPage.tsx` — `typecheck` OK, `build` OK
- [x] US3-3 [P] Prevent duplicate registrations (idempotency key) — campo `idempotency_key` no form admin, RPC devolve `already_registered: true` — `typecheck` OK, `build` OK

### US4: Acumulação de pontos por compra
- [x] US4-1 [P] Calculate points based on amount and rules — `private.calculate_points()` + `private.apply_purchase()` no banco; `admin_register_purchase` devolve `points_awarded` — `npm run db:validate` 24/24 OK
- [x] US4-2 [P] Update customer's point balance — `admin_register_purchase` devolve `points_balance`; `src/lib/api.ts` `fetchCustomer` exibe saldo — `typecheck` OK, `build` OK
- [x] US4-3 [P] Trigger reward assignment when threshold reached — `src/pages/AdminPage.tsx` lista recompensas via `fetchActiveRewards`, `redeemReward` via RPC `admin_redeem_reward` com validação de saldo e idempotência — `typecheck` OK, `build` OK, `prettier` OK

### US5: Histórico de movimentações (imutável)
- [x] US5-1 [P] Write transactions to audit_log table (append-only) — triggers append-only no banco; `npm run db:validate` 24/24 OK
- [x] US5-2 [P] Provide read access to history — `fetchCustomerHistory` em `src/lib/api.ts`, exibido em tabela no `src/pages/AdminPage.tsx` — `typecheck` OK, `build` OK
- [x] US5-3 [P] Verify immutability (no UPDATE/DELETE on logs) — triggers de banco impedem alterações — `npm run db:validate` 24/24 OK

## Checkpoint: Todas as funcionalidades concluídas

- **US1**: Cadastro cliente com validações (CPF, email, telefone, CEP)
- **Login admin**: Supabase Auth com email/senha
- **US3**: Compra via QR Code (scanner câmera + UUID manual, idempotência)
- **US4**: Pontos e resgate de recompensas
- **US5**: Histórico de movimentações em tabela
- **US2**: Carteiras digitais (Google Wallet + Apple Wallet builders + UI admin)
- **T006**: Edge Functions `register-purchase`, `issue-card`, `wallet-webhook`
- **T009**: Configuração de ambiente e chave de criptografia PII
- **T010**: Guia de deploy para produção (`DEPLOY.md`)

## Notes
- All tests should target ≥85% coverage
- No hardcoded values — use environment variables
- LGPD compliance: consent checkbox before collecting CPF/email/celular
