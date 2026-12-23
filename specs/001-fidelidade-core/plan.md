# Implementation Plan: Sistema de Fidelidade Digital Dona Rafa

**Branch**: `001-fidelidade-core` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

## Summary

Sistema de fidelidade digital para Dona Rafa Doceria: cadastro de clientes (nome, CPF, e-mail, celular, CEP), cartões de fidelidade em Google/Apple Wallet, registro de compras via QR Code no painel administrativo, acumulação de pontos e histórico imutável de movimentações.

## Technical Context

**Language/Version**: TypeScript 7.1.2 (strict), Node.js 22 LTS

**Primary Dependencies**: React 19, Vite 8, Supabase JS 2.121, Supabase CLI 3.7

**Storage**: PostgreSQL (via Supabase) — tabelas: customers, loyalty_cards, purchases, rewards, redemptions, administrators, audit_log

**Testing**: Vitest (unit), Playwright (e2e) — a instalar na fase de testes

**Target Platform**: Web PWA (desktop + mobile), painel admin responsivo

**Project Type**: web-app (frontend React + backend Supabase Edge Functions)

**Performance Goals**: resposta < 500ms em operações CRUD; 1000 transações simultâneas

**Constraints**: HTTPS obrigatório; dados sensíveis criptografados em campo (pgcrypto); JWT com expiração curta

**Scale/Scope**: ~500-2000 clientes ativos inicialmente

## Constitution Check

✅ Stack conforma constituição (React+Vite+TS frontend, Supabase backend)
✅ Segurança por design (criptografia CPF, RLS no PostgreSQL)
✅ Sem sobre-engenharia — MVP primeiro
✅ LGPD compliance (coleta mínima, consentimento, auditoria)

## Project Structure

```text
proj-dona-rafa/
├── specs/001-fidelidade-core/
│   ├── spec.md
│   ├── plan.md
│   ├── research.md
│   ├── data-model.md
│   ├── quickstart.md
│   └── contracts/
├── src/                    # Frontend React (PWA)
│   ├── components/
│   ├── pages/
│   ├── lib/                # supabase client, utils
│   └── App.tsx
├── supabase/
│   ├── migrations/         # SQL migrations
│   ├── functions/          # Edge Functions (Deno)
│   └── config.toml
├── docs/
│   ├── ARCHITECTURE.md
│   └── SECURITY.md
├── index.html
├── vite.config.ts
└── package.json
```

## Phased Delivery

### Phase 0: Research & Validation
- [ ] Verificar limites do plano Supabase (projetos, storage, edge functions)
- [ ] Validar fluxo Google Wallet API (LoyaltyClass/Object)
- [ ] Validar requisitos Apple PassKit (certificados, Pass Type ID)

### Phase 1: Database & Core
- [x] Migration 001: criar tabelas (customers, loyalty_cards, purchases, rewards, redemptions, administrators, audit_log) — + `wallet_passes`, `loyalty_rules`
- [x] RLS policies para cada tabela
- [x] Triggers para histórico imutável e auditoria
- [x] RPCs no banco: register_customer, admin_register_purchase, admin_redeem_reward, admin_issue_card, etc. (`contracts/rpc-functions.md`)
- [x] Edge Function: register-purchase (wrapper fino sobre a RPC, com rate limit) — `supabase/functions/register-purchase/index.ts`
- [x] Edge Function: issue-card (wrapper thin sobre a RPC) — `supabase/functions/issue-card/index.ts`
- [x] Harness de validação local (PGlite + pgcrypto) — `npm run db:validate`

### Phase 2: Frontend Core
- [x] Página de cadastro de cliente com validação de CPF — `src/pages/RegisterPage.tsx`, `typecheck` OK, `build` OK, `test` 10/10 OK
- [x] Login de administrador (Supabase Auth) — `src/lib/auth.ts`, `src/pages/LoginPage.tsx`, `src/App.tsx` rotas `/login`, `/admin` — `typecheck` OK, `test` 10/10 OK
- [x] Registro de compra via QR Code — `src/lib/api.ts` (`registerPurchase`), `src/pages/AdminPage.tsx`, `src/components/QrScanner.tsx` (scanner câmera + UUID manual) — `typecheck` OK, `build` OK
- [x] Acumulação de pontos + resgate de recompensas — `src/lib/api.ts` (`fetchCustomer`, `redeemReward`, `fetchActiveRewards`), `src/pages/AdminPage.tsx` (saldo, recompensas, resgate com idempotência) — `typecheck` OK, `build` OK
- [x] Histórico de movimentações — `fetchCustomerHistory` em `src/lib/api.ts`, tabela no `src/pages/AdminPage.tsx` — `typecheck` OK, `build` OK
- [ ] Página do cartão de fidelidade (PWA)
- [ ] Painel admin: leitura de QR Code (camera API)
- [ ] Painel admin: listagem de movimentações

### Phase 3: Wallet Integration
- [x] Google Wallet: LoyaltyClass + LoyaltyObject payload builders (`src/lib/wallets.ts`)
- [x] Apple Wallet: .pkpass JSON builder (`src/lib/wallets.ts`)
- [x] UI de emissão e listagem de carteiras no admin (`src/pages/AdminPage.tsx`)
- [x] RPC cliente: `fetchWalletPasses`, `issueWalletPass` (`src/lib/api.ts`)
- [x] Webhooks de atualização de cartão — `supabase/functions/wallet-webhook/index.ts`, migration 005 com `admin_update_wallet_pass`
- [x] Edge Function: register-purchase (wrapper fino sobre a RPC, com rate limit) — `supabase/functions/register-purchase/index.ts`
- [x] Edge Function: issue-card (wrapper thin sobre a RPC) — `supabase/functions/issue-card/index.ts`

## Implementation Steps

1. **Configurar Supabase local + remoto** (supabase init, config.toml)
2. **Migrations do banco** (ordem: customers → loyalty_cards → purchases → rewards → redemptions → administrators → audit_log)
3. **RLS + triggers de auditoria**
4. **Edge Functions** (register-purchase, issue-card)
5. **Frontend**: cadastro, cartão, admin
6. **Wallet integration** (feature separada: 002-wallets)

## Manual Verification Requirements

- Cadastro de cliente com CPF válido/inválido
- Registro de compra com QR Code válido/inválido
- Verificar auditoria no banco após operações
- Testar duplicação de QR Code (idempotência)

## Out of Scope

- Google/Apple Wallet APIs (feature 002)
- Delivery (futuro)
- Pagamentos
