# Deploy para produção — Dona Rafa Doceria

Este guia cobre o deploy da feature `001-fidelidade-core` no Supabase Cloud.

## Pré-requisitos

- Conta no Supabase Cloud (projeto criado)
- Supabase CLI instalado: `npm install -g supabase` ou `brew install supabase`
- Variáveis de ambiente préenchidas em `.env` (não commitar)

## 1. Criar arquivo `.env` (não commitar)

Copie `.env.example` para `.env` e preencha com valores reais:

```bash
cp .env.example .env
```

### Variáveis obrigatórias

| Variável | Onde obter | Escopo |
|----------|-----------|--------|
| `VITE_SUPABASE_URL` | Dashboard Supabase > Settings > API | Frontend |
| `VITE_SUPABASE_ANON_KEY` | Dashboard Supabase > Settings > API | Frontend |
| `SUPABASE_SERVICE_ROLE_KEY` | Dashboard Supabase > Settings > API | Edge Functions / servidor |
| `ENCRYPTION_KEY` | `npm run encryption:setup` | Banco + Edge Functions |
| `ADMIN_EMAIL` | Sua escolha | Edge Functions / servidor |
| `ADMIN_PASSWORD` | Sua escolha | Edge Functions / servidor |

### Variáveis opcionais (carteiras digitais)

| Variável | Onde obter | Escopo |
|----------|-----------|--------|
| `GOOGLE_WALLET_ISSUER_ID` | Google Pay & Wallet Console | Edge Functions |
| `GOOGLE_WALLET_CLASS_ID` | Google Pay & Wallet Console | Edge Functions |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Google Cloud Service Account | Edge Functions |
| `APPLE_PASS_TYPE_ID` | Apple Developer Certificates | Edge Functions |
| `APPLE_TEAM_ID` | Apple Developer Team | Edge Functions |

> **Importante:** `VITE_*` variáveis são expostas no bundle do frontend. Todas as demais devem ficar apenas nos segredos do servidor.

## 2. Gerar a chave de criptografia

```bash
npm run encryption:setup
```

Adicione a chave gerada ao `.env` e aplique no banco de produção via SQL:

```sql
ALTER DATABASE postgres SET app.settings.encryption_key = '<sua-chave>';
```

## 3. Login no Supabase CLI

```bash
supabase login
```

## 4. Vincular o projeto remoto

```bash
supabase link --project-ref <seu-project-ref>
```

O `project-ref` está no Dashboard Supabase > Settings > General.

## 5. Empurrar migrations para o banco de produção

```bash
supabase db push
```

Isso aplica as 5 migrations na ordem:
1. `000001_enums_and_tables.sql` — tabelas base
2. `000002_functions_and_triggers.sql` — funções de criptografia e triggers
3. `000003_rls_policies.sql` — políticas de segurança (RLS)
4. `000004_rpc_functions.sql` — RPCs (`admin_register_purchase`, `admin_issue_card`, etc.)
5. `000005_wallet_pass_webhook_rpc.sql` — RPC `admin_update_wallet_pass`

## 6. Criar o administrador no banco de produção

Após o `db push`, execute no SQL Editor do Dashboard:

```sql
-- Criar o admin via Auth (no dashboard) ou diretamente na tabela administrators
INSERT INTO public.administrators (email, password_hash)
VALUES ('<admin-email>', '<senha-hash-gerado-no-banco>');
```

Ou use o endpoint de login admin (`/login` no frontend) com credenciais do `.env`.

## 7. Deploy das Edge Functions

```bash
supabase functions deploy register-purchase
supabase functions deploy issue-card
supabase functions deploy wallet-webhook
```

## 8. Configurar secrets das Edge Functions

```bash
supabase secrets set SUPABASE_URL=<sua-url> SUPABASE_SERVICE_ROLE_KEY=<sua-chave>
supabase secrets set ENCRYPTION_KEY=<sua-chave-de-criptografia>
supabase secrets set GOOGLE_WALLET_ISSUER_ID=<seu-issuer-id>
supabase secrets set GOOGLE_WALLET_CLASS_ID=<sua-class-id>
supabase secrets set APPLE_PASS_TYPE_ID=<seu-pass-type-id>
supabase secrets set APPLE_TEAM_ID=<seu-team-id>
```

## 9. Build e deploy do frontend

```bash
npm run build
```

O output vai para `dist/`. Faça o deploy para seu provedor de hospedagem (Vercel, Netlify, Cloudflare Pages, etc.) com as variáveis `VITE_*` configuradas.

## 10. Configurar URLs de redirect do Auth

No Dashboard Supabase > Authentication > URL Configuration, adicione:
- Site URL: `https://seu-dominio.com`
- Additional redirect URLs: `https://seu-dominio.com/login`, `https://seu-dominio.com/admin`

## Checklist final

- [ ] `.env` preenchido (não commitar)
- [ ] Chave de criptografia aplicada no banco de produção
- [ ] Migrations aplicadas (`supabase db push`)
- [ ] Edge Functions deployadas (3 funções)
- [ ] Secrets das Edge Functions configuradas
- [ ] Frontend buildado e deployado
- [ ] URLs de redirect do Auth configuradas
- [ ] Login admin funcionando
- [ ] Compra via QR testada em produção

## Estrutura de arquivos para deploy

```
supabase/
  config.jsonc          # Config do Supabase CLI
  migrations/
    000001_enums_and_tables.sql
    000002_functions_and_triggers.sql
    000003_rls_policies.sql
    000004_rpc_functions.sql
    000005_wallet_pass_webhook_rpc.sql
  functions/
    register-purchase/
      index.ts          # Edge Function: registro de compra via QR
    issue-card/
      index.ts          # Edge Function: emissão de carteira digital
    wallet-webhook/
      index.ts          # Edge Function: webhook de atualização de carteira
scripts/
  setup-encryption-key.mjs   # Script para gerar ENCRYPTION_KEY
  validate-db.mjs            # Harness PGlite (validação local)
src/
  lib/
    api.ts                # Cliente API com todas as chamadas RPC
    supabase.ts           # Cliente Supabase tipado
    auth.ts               # Auth admin (Supabase Auth)
    validation.ts         # Validações CPF, email, telefone, CEP
    wallets.ts            # Builders Google Wallet + Apple Wallet
  pages/
    RegisterPage.tsx      # US1: cadastro cliente
    LoginPage.tsx         # Login admin
    AdminPage.tsx         # US3/4/5/2: painel admin completo
  components/
    QrScanner.tsx         # Scanner QR com câmera + UUID manual
  App.tsx                 # Rotas HashRouter (/login, /admin)
```

## Comandos resumidos

```bash
# Setup local
npm install
npm run encryption:setup          # gera ENCRYPTION_KEY
cp .env.example .env              # edite com valores reais

# Deploy Supabase
supabase login
supabase link --project-ref <ref>
supabase db push
supabase functions deploy register-purchase
supabase functions deploy issue-card
supabase functions deploy wallet-webhook
supabase secrets set ...

# Deploy frontend
npm run build
# deploy da pasta dist/ para seu provedor de hospedagem
```
