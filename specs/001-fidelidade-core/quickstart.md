# Quickstart — Validar as migrations localmente (sem Docker)

## Pré-requisitos

- Node 22+ (já instalado)
- Dependências do harness: `npm install` (instala `@electric-sql/pglite` como devDependency)

## Rodar a validação

```bash
cd /home/noxer/proj-dona-rafa
npm run db:validate
```

O comando executa `scripts/validate-db.mjs`, que:

1. Sobe um PostgreSQL 19 real em WASM (PGlite) com a extensão `pgcrypto`.
2. Emula o ambiente Supabase: roles `anon`, `authenticated`, `service_role`; schema `auth` com `auth.users` e `auth.uid()`; GUC `app.settings.encryption_key`.
3. Aplica **todas** as migrations de `supabase/migrations/` em ordem alfabética.
4. Executa os cenários de aceitação (cadastro, CPF inválido, duplicidade, idempotência, saldo, RLS, auditoria imutável, rotação de QR, cancelamento de resgate) e falha com exit code 1 no primeiro `FAIL`.

## Aplicar no Supabase (quando houver projeto/nuvem disponível)

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push            # aplica migrations
```

Definir a chave de criptografia no banco (uma vez, fora do git):

```sql
ALTER DATABASE postgres SET app.settings.encryption_key = '<chave-32-bytes-em-hex-ou-frase-longa>';
-- reconectar a sessão (ou SELECT pg_reload_conf() não basta; nova conexão lê o GUC)
```

Sem Docker no ambiente local, não é possível `npx supabase start` (falha com `docker: command not found`). O harness PGlite é a via de verificação local.

## Promover o primeiro admin

Depois do primeiro login Supabase Auth, inserir o usuário em `administrators` via SQL (dashboard/service_role):

```sql
INSERT INTO public.administrators (id, email, role) VALUES ('<auth-user-uuid>', '<email>', 'owner');
```

## Estrutura das migrations

| Arquivo | Conteúdo |
|---|---|
| `supabase/migrations/20261221000001_enums_and_tables.sql` | extensão pgcrypto, schema private, enums, tabelas, índices, seed de `loyalty_rules` |
| `supabase/migrations/20261221000002_functions_and_triggers.sql` | helpers de cripto/validação, auditoria, pontos, updated_at |
| `supabase/migrations/20261221000003_rls_policies.sql` | `is_admin()`, RLS em todas as tabelas, grants e revokes |
| `supabase/migrations/20261221000004_rpc_functions.sql` | RPCs públicas e administrativas |
