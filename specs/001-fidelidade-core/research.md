# Research — 001 Fidelidade Core

**Data**: 2026-12-21 | **Feature**: `001-fidelidade-core`

## R1 — Criptografia de PII (CPF, e-mail, celular)

**Decisão**: pgcrypto. Para cada campo sensível guardamos dois valores:
- `*_enc bytea` = `pgp_sym_encrypt(valor_normalizado, chave)` — recuperável apenas por RPC autorizada.
- `*_hash text` = `encode(hmac(valor_normalizado, chave, 'sha256'), 'hex')` — busca, unicidade (`UNIQUE`) e deduplicação.

**Por quê**: `pgp_sym_encrypt` é determinístico apenas com IV explícito; sem IV o ciphertext é não-determinístico (bom: não vaza padrões) e por isso o hash separado é necessário para `UNIQUE(cpf_hash)`. HMAC com a mesma chave-mestra evita armazenar hash "nu" (vulnerável a rainbow table de CPF, que tem só 10^11 combinações). A chave vive no GUC `app.settings.encryption_key` (em produção: `ALTER DATABASE ... SET` ou Vault), nunca em tabela do schema `public`.

**Alternativas descartadas**: `pgp_pub_encrypt` (gestão de par de chaves mais chata, sem ganho real para MVP); hash puro SHA-256 de CPF (quebrável por força bruta offline); criptografia no frontend (chave no cliente = pior).

## R2 — Modelo de acesso

**Decisão**: RLS habilitado em todas as tabelas; default deny. `anon` não recebe `SELECT` em nenhuma tabela. `authenticated` só enxerga linhas permitidas pela policy. Toda escrita de negócio acontece via RPC `SECURITY DEFINER` com `SET search_path = public, private, pg_temp`. Duas RPCs são públicas: `register_customer` (cadastro anônimo) e `list_active_rewards` (catálogo). O resto exige `public.is_admin()` = existe linha ativa em `administrators` com `id = auth.uid()`.

**Por quê**: clientes não têm conta/auth no MVP — o QR token é a credencial do cliente. Admin tem login Supabase Auth. Funções `SECURITY DEFINER` permitem validação centralizada e auditável sem expor PII.

## R3 — QR Token

**Decisão**: `loyalty_cards.qr_token uuid UNIQUE DEFAULT gen_random_uuid()`. Conteúdo do QR = o UUID puro em texto (36 chars). Scanner aceita UUID cru e, por conveniência, `donarafa://card/<uuid>`. Rotação via `admin_rotate_qr_token` invalida imediatamente o anterior (compras com token antigo falham). Revogação via `status='revoked'`.

**Por quê**: UUID v4 é não-enumerável (122 bits), cabe num QR pequeno, gera imagem nítida em impressão pequena, e é comparável por igualdade indexada. Sem assinatura JWT para não depender de relógio/segredo no momento da leitura.

## R4 — Regra de pontuação

**Decisão**: tabela `loyalty_rules` (linha única, `id boolean PRIMARY KEY DEFAULT true CHECK (id)`) com `cents_per_point int DEFAULT 500` e `min_purchase_cents int DEFAULT 0`. Pontos = `floor(amount_cents / cents_per_point)`, zero se `amount_cents < min_purchase_cents`. Alterar a regra não recalcula pontos passados (cada compra guarda `points_awarded`).

**Por quê**: spec diz "1 ponto por R$ 5" e "R$ 10 → 2 pontos" (US4), ou seja, floor sobre centavos. Guardar o valor concedido na linha da compra é o que permite auditoria e mudança de regra sem retroatividade.

## R5 — Imutabilidade da auditoria

**Decisão**: `audit_log` append-only, alimentada por trigger genérico `AFTER INSERT/UPDATE/DELETE` em todas as tabelas de negócio. Trigger `BEFORE UPDATE OR DELETE` levanta exceção. `REVOKE UPDATE, DELETE, TRUNCATE` de `anon`, `authenticated`, `service_role`. `INSERT` direto também é revogado (só o trigger `SECURITY DEFINER` escreve).

**Por quê**: §IV da constituição. Trigger genérico evita esquecimento por tabela. `service_role` também perde o privilégio no `TRUNCATE` — em Supabase, `BYPASSRLS` não ignora `REVOKE`.

## R6 — Idempotência

**Decisão**: `purchases.idempotency_key text UNIQUE` e `redemptions.idempotency_key text UNIQUE`. A RPC tenta inserir com `ON CONFLICT (idempotency_key) DO NOTHING`; se não inseriu, faz `SELECT` da linha existente e devolve com `"duplicate": true`.

**Por quê**: o admin pode escanear o mesmo QR duas vezes ou a rede pode repetir a requisição. A constraint é a única garantia à prova de corrida; checar antes de inserir não é.

## R7 — Carteiras digitais (feature 002)

**Decisão**: fora de escopo nesta feature, mas o modelo já reserva `wallet_passes(card_id, platform, external_id, status, ...)`. Nenhuma dependência de Google/Apple API nas migrations 001.

**Por quê**: plan.md coloca wallets em 002; o contrato de dados fica pronto sem código.

## R8 — Validação local sem Docker

**Decisão**: como não há Docker/Podman no ambiente, a validação das migrations é feita com **PGlite** (`@electric-sql/pglite` + contrib `pgcrypto` — PostgreSQL 19 real em WASM). O harness `scripts/validate-db.mjs` cria um bootstrap que imita o Supabase (roles `anon`/`authenticated`/`service_role`, schema `auth` com `auth.users` e `auth.uid()`, GUCs), aplica todas as migrations em ordem e executa cenários de aceitação com asserção.

**Por quê**: §VII da constituição. PGlite roda SQL de verdade, incluindo RLS, triggers, `SECURITY DEFINER` e pgcrypto. É a verificação mais próxima do Supabase possível sem Docker.
