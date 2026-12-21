# Dona Rafa Doceria — Constitution

**Version**: 1.0.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21

## Core Principles

### I. Stack Fixo e Enxuto (NON-NEGOTIABLE)
Frontend React 19 + Vite + TypeScript (strict). Backend Supabase (PostgreSQL, RLS, RPCs, Edge Functions). Nada de framework extra de estado, ORM ou servidor próprio sem aprovação explícita. Menos peças = menos superfície de ataque e menos manutenção para uma doceria.

### II. Dados Pessoais São Veneno (LGPD por Design)
CPF, e-mail e celular nunca são armazenados em texto plano. Sempre: `hash` (HMAC-SHA256 com chave) para busca/unicidade + `bytea` cifrado com `pgp_sym_encrypt` para leitura autorizada. Chave fora do schema público. Consentimento (`consent_at`) é obrigatório no cadastro. Coleta mínima: nada além do necessário para a fidelidade.

### III. Banco é a Fonte da Verdade
Toda regra de negócio crítica (pontos, saldo, idempotência, imutabilidade) vive no PostgreSQL — em constraints, triggers e funções `SECURITY DEFINER`. O frontend não calcula pontos nem decide saldo; ele chama RPCs.

### IV. Auditoria Imutável
`audit_log` é append-only. `UPDATE`/`DELETE` são bloqueados por trigger e por privilégios. Toda escrita em tabela de negócio gera registro. Histórico não se apaga — se corrige com novo lançamento.

### V. Idempotência em Toda Escrita de Dinheiro/Ponto
Compra e resgate exigem `idempotency_key` única. Requisição repetida devolve o resultado anterior sem duplicar pontos. QR Code é bearer token: rotacionável, revogável.

### VI. Simplicidade > Elegância (YAGNI)
MVP primeiro. Nenhuma abstração antes do segundo uso. Sem fila, sem cache, sem microserviço. Se dá para fazer com uma RPC e uma constraint, faz-se assim.

### VII. Testes Reais e Verificáveis
Toda migration precisa rodar contra um PostgreSQL real antes do commit (harness local com PGlite quando não há Docker) cobrindo: cadastro, CPF inválido, idempotência, saldo, RLS, imutabilidade da auditoria. "Parece certo" não é verificação.

## Segurança e Operação

- RLS habilitado em **todas** as tabelas do schema `public`; default deny.
- Escritas privilegiadas apenas via RPCs `SECURITY DEFINER` com `SET search_path` fixo, ou `service_role`.
- Funções de admin validam `public.is_admin()` (registro em `administrators` com `active = true`).
- Segredos só em variáveis de ambiente / GUC (`app.settings.encryption_key`); nunca no git.
- `anon` não lê PII. `authenticated` só lê o que a RLS permitir.
- Migrations são versionadas e imutáveis após aplicadas em produção; correção = nova migration.
- Operação de banco em produção só com `supabase db push` revisado e backup prévio.

## Fluxo de Desenvolvimento (Spec-Driven)

1. `specify` — o que e por quê (sem stack).
2. `clarify` — resolver ambiguidades.
3. `plan` — arquitetura, contratos, fases.
4. `tasks` — checklist executável.
5. `build` — implementar a fatia completa, validar com execução real, marcar tasks, commitar.

Cada feature nasce e morre numa branch `NNN-nome` com `specs/NNN-nome/`. Sem spec, não há código.

## Governança

Esta constituição sobrepõe-se a preferências de estilo e conveniências momentâneas. Emendas exigem atualização deste arquivo, justificativa em uma linha e bump de versão. Desvios só são aceitos se registrados no `plan.md` como Complexity Tracking.
