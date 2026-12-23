# CAPSULE — Dona Rafa Doceria

> Estado compacto do projeto. Ler no início de toda sessão ANTES de qualquer histórico.
> Atualizar ao fechar cada bloco de trabalho. Máx ~60 linhas.

## Agora (2026-12-21)
- Branch: `001-fidelidade-core` | dir: `/home/noxer/proj-dona-rafa`
- Último commit: `92f74d8 feat(us4-us5): pontos, recompensas e histórico de movimentações`
- Fase 0 (research) + Fase 1 (banco) concluídas. US1 (cadastro) + login admin + US3 completa (compra via QR com scanner câmera + UUID manual) + US4 (pontos + resgate recompensas) + US5 (histórico movimentações) concluídos e verificados.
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

## Pendências (tasks.md)
- US2: carteiras digitais (feature 002, futuro)
- T006: Edge Functions register-purchase / issue-card (fase de frontend)

## Concluído (último commit 92f74d8)
- US1 cadastro cliente completo (validação CPF/email/telefone/CEP, erros PT)
- Login admin Supabase Auth (`src/lib/auth.ts`, `src/pages/LoginPage.tsx`)
- US3-1 scanner QR via camera API (`src/components/QrScanner.tsx`, `src/pages/AdminPage.tsx`)
- US3-2/3 registro compra via QR + idempotência (`src/lib/api.ts` `registerPurchase`)
- US4-1/2/3 pontos + resgate recompensas (`src/lib/api.ts`, `src/pages/AdminPage.tsx`)
- US5-1/2/3 histórico de movimentações (tabela no `src/pages/AdminPage.tsx`)
- Rotas `/`, `/login`, `/admin` no `src/App.tsx`
- `.env.example` com variáveis documentadas
