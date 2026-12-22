# CAPSULE — Dona Rafa Doceria

> Estado compacto do projeto. Ler no início de toda sessão ANTES de qualquer histórico.
> Atualizar ao fechar cada bloco de trabalho. Máx ~60 linhas.

## Agora (2026-12-21)
- Branch: `001-fidelidade-core` | dir: `/home/noxer/proj-dona-rafa`
- Fase 1 (planejamento) + Fase 2 banco (schema, RLS, auditoria, RPCs, harness PGlite 24/24) concluídas.
- US1 frontend concluído: `src/pages/RegisterPage.tsx` (form cadastro, validação CPF/email/telefone/CEP, erros em PT, cartão com QR Code), `src/lib/validation.ts`, `src/lib/api.ts`, `src/lib/supabase.ts`, `src/App.tsx` (rotas), `src/styles.css`, `src/vite-env.d.ts`, `index.html`, `vitest.config.ts`, `package.json`.
- Verificação real: `npm run typecheck` OK, `npm test` 10/10 OK, `npm run build` OK, `prettier --check` OK.
- ts 7.1.2 incompatível com typescript-eslint → lint removido; verificação = tsc + vitest + prettier.

## Comandos
- validar banco: `npm run db:validate` (24/24 cenários PGlite)
- build: `npm run build`
- typecheck: `npm run typecheck`
- testes: `npm test`
- dev: `npm run dev`

## Mapa de arquivos-chave
- `supabase/migrations/` — 4 migrations
- `scripts/validate-db.mjs` — harness PGlite com pgcrypto
- `specs/001-fidelidade-core/` — spec, plan, tasks, data-model, research, quickstart, contracts
- `src/` — App.tsx, main.tsx, lib/{api,supabase,validation}, pages/RegisterPage.tsx, styles.css

## Contratos essenciais
- `register_customer(p_full_name,p_cpf,p_email,p_phone,p_cep,p_consent)` → `{customer_id, card_id, card_number, qr_token, points_balance}`; erros PT.
- `admin_register_purchase(p_qr_token,p_amount_cents,p_idempotency_key)` → idempotente.
- QR = UUID do `qr_token`; aceita `donarafa://card/<uuid>`.
- Admin: `is_admin()` + Supabase Auth (JWT).

## Decisões
- PII cifrada com pgcrypto + HMAC (data-model.md); nunca expor `*_enc`.
- Wallet (Google/Apple) = feature 002, fora deste escopo.
- Sem histórico de sessão longo: cápsula + sessão nova (`/new`) ao trocar provider.

## Pendências no tasks.md
- T005 auth admin no frontend; T006 estrutura de API/rotas; T009 env/secrets no deploy
- US2 wallet (feature 002), US3 scanner QR (página admin), US4 pontos (RPC pronta), US5 histórico (RPC pronta)
