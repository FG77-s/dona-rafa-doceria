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

- [ ] T001 Create project structure per implementation plan
- [ ] T002 Initialize Node.js project with dependencies (React, Vite, TS)
- [ ] T003 Configure linting and formatting tools (eslint, prettier)

## Phase 2: Foundational (Blocking Prerequisites) ⚠️ CRITICAL

- [ ] T004 Setup database schema and migration framework (PostgreSQL via Supabase)
- [ ] T005 Implement authentication/authorization framework (Supabase Auth + JWT)
- [ ] T006 Setup API routing and middleware structure
- [ ] T007 Create base models/entities (customers, loyalty_cards, purchases, rewards, redemptions, administrators)
- [ ] T008 Configure error handling and logging infrastructure
- [ ] T009 Setup environment configuration management (.env, secrets)

## Phase 3: User Story 1 - Cadastro de Cliente (Priority: P1) 🎯 MVP

### US1: Cadastro de cliente com dados pessoais
- [ ] US1-1 [P] Create client registration form with validation (nome, CPF, email, celular, CEP)
- [ ] US1-2 [P] Validate CPF format using algorithm
- [ ] US1-3 [P] Store personal data encrypted at rest (pgcrypto)
- [ ] US1-4 [P] Display validation errors clearly
- [ ] US1-5 [P] Test independent: can register valid data → record created; invalid CPF → error shown

### US2: Emissão de cartão de fidelidade em carteiras digitais
- [ ] US2-1 [P] Integrate Google Wallet API (LoyaltyClass, LoyaltyObject)
- [ ] US2-2 [P] Generate Apple PassKit pass (Pass Type ID, .pkpass)
- [ ] US2-3 [P] Issue card to both wallet platforms on request
- [ ] US2-4 [P] Handle missing wallet account gracefully

### US3: Registro de compra via QR Code
- [ ] US3-1 [P] Implement QR code scanner (camera/webcam endpoint)
- [ ] US3-2 [P] Map QR code to purchase transaction
- [ ] US3-3 [P] Prevent duplicate registrations (idempotency key)

### US4: Acumulação de pontos por compra
- [ ] US4-1 [P] Calculate points based on amount and rules
- [ ] US4-2 [P] Update customer's point balance
- [ ] US4-3 [P] Trigger reward assignment when threshold reached

### US5: Histórico de movimentações (imutável)
- [ ] US5-1 [P] Write transactions to audit_log table (append-only)
- [ ] US5-2 [P] Provide read access to history
- [ ] US5-3 [P] Verify immutability (no UPDATE/DELETE on logs)

## Phase 4: Wallet Integration (Feature 002 — Future)

- [ ] W01 Google Wallet API integration
- [ ] W02 Apple PassKit integration

## Checkpoint: Foundation ready — user story implementation can begin in parallel

## Notes
- All tests should target ≥85% coverage
- No hardcoded values — use environment variables
- LGPD compliance: consent checkbox before collecting CPF/email/celular
