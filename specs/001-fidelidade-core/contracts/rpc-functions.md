# Contract — RPC Functions

**Feature**: `001-fidelidade-core` | Todas as funções vivem em `public`.

Convenções:
- Toda função é `SECURITY DEFINER` com `SET search_path = public, private, pg_temp`.
- Erros são levantados com `RAISE EXCEPTION` e mensagem em português (código SQLSTATE definido quando relevante).
- Respostas são `jsonb` — nunca retornam colunas `*_enc` decifradas para `anon`/`authenticated` além do explicitamente listado.

## Público (anon, authenticated)

### `register_customer(p_full_name text, p_cpf text, p_email text, p_phone text, p_cep text, p_consent boolean) → jsonb`

Cria cliente + cartão na mesma transação.

Retorno:
```json
{
  "customer_id": "uuid",
  "card_id": "uuid",
  "card_number": "DR-7K3M-9QX2",
  "qr_token": "uuid",
  "points_balance": 0
}
```

Erros:
| Situação | Mensagem |
|---|---|
| `p_consent` falso/nulo | `consentimento LGPD obrigatório` |
| nome vazio/curto | `nome inválido` |
| CPF inválido (formato ou dígito) | `CPF inválido` |
| e-mail malformado | `e-mail inválido` |
| celular sem 10–11 dígitos | `celular inválido` |
| CEP fora do padrão | `CEP inválido` |
| CPF já cadastrado | `cliente já cadastrado para este CPF` (SQLSTATE `23505` propagado) |
| e-mail já cadastrado | `cliente já cadastrado para este e-mail` |

### `list_active_rewards() → jsonb`

Catálogo público (`id`, `name`, `description`, `points_cost`). Não exige admin.

## Administrativas (exigem `public.is_admin()`)

Todas levantam `acesso negado` (SQLSTATE `42501`) se `is_admin()` for falso.

### `admin_get_customer(p_customer_id uuid) → jsonb`
Devolve dados decifrados + saldo + cartão:
```json
{
  "id": "uuid", "full_name": "...", "cpf": "123.456.789-09", "email": "...", "phone": "...",
  "cep": "...", "points_balance": 10, "consent_at": "iso", "created_at": "iso",
  "card": { "id": "uuid", "card_number": "DR-...", "qr_token": "uuid", "status": "active" }
}
```

### `admin_update_customer(p_customer_id uuid, p_full_name text DEFAULT NULL, p_email text DEFAULT NULL, p_phone text DEFAULT NULL, p_cep text DEFAULT NULL) → jsonb`
Atualiza apenas campos não nulos; revalida e re-cifra. Não permite alterar CPF (CPF é a identidade; correção = novo cadastro + auditoria). Retorna `{"customer_id": ..., "updated": [campos]}`.

### `admin_issue_card(p_customer_id uuid) → jsonb`
Idempotente: se o cliente já tem cartão ativo devolve `{"card_id`, `card_number`, `qr_token`, `status`, `created": false}`; se não tem (ou revogado), cria/renova e devolve `created: true`.

### `admin_rotate_qr_token(p_customer_id uuid) → jsonb`
```json
{ "card_id": "uuid", "qr_token": "novo-uuid", "previous_token_invalidated": true }
```

### `admin_register_purchase(p_qr_token uuid, p_amount_cents integer, p_idempotency_key text) → jsonb`
Registra compra do cliente dono do token.
```json
{
  "purchase_id": "uuid", "customer_id": "uuid", "amount_cents": 5000,
  "points_awarded": 10, "points_balance": 10, "already_registered": false
}
```
- `p_idempotency_key` obrigatório e não vazio.
- Token inexistente → `QR Code inválido`.
- Cartão revogado → `cartão revogado`.
- `amount_cents <= 0` → `valor da compra deve ser maior que zero`.
- Chave repetida → devolve o registro original com `already_registered: true` (saldo não muda).

### `admin_list_purchases(p_customer_id uuid DEFAULT NULL, p_limit integer DEFAULT 50, p_before timestamptz DEFAULT NULL) → jsonb`
Lista em ordem cronológica decrescente. `p_limit` limitado a 200. Inclui `total_count` do cliente quando `p_customer_id` é informado.

### `admin_list_customer_history(p_customer_id uuid) → jsonb`
```json
{ "customer_id": "...", "points_balance": 3, "entries": [ { "kind": "purchase|redemption", "at": "iso", "points": 10, "amount_cents": 5000, "status": null }, ... ] }
```
`entries` ordenado por `at` crescente (cronológico).

### `admin_create_reward(p_name text, p_description text, p_points_cost integer) → jsonb`

### `admin_set_reward_active(p_reward_id uuid, p_active boolean) → jsonb`

### `admin_redeem_reward(p_qr_token uuid, p_reward_id uuid, p_idempotency_key text) → jsonb`
- Saldo insuficiente → `saldo insuficiente`.
- Recompensa inativa → `recompensa inativa`.
- Repetição da chave → devolve registro original com `already_registered: true`.
```json
{ "redemption_id": "...", "customer_id": "...", "points_spent": 10, "points_balance": 0, "status": "pending", "already_registered": false }
```

### `admin_cancel_redemption(p_redemption_id uuid) → jsonb`
Só permitido em `pending`/`fulfilled`; marca `cancelled`, devolve pontos (`points_balance += points_spent`) uma única vez. Retorno `{"redemption_id`,`status":"cancelled","points_refunded","points_balance"}`.

### `admin_update_rules(p_cents_per_point integer, p_min_purchase_cents integer DEFAULT 0) → jsonb`
Atualiza a linha única de `loyalty_rules`. Não recalcula o passado.

## Helpers internos (schema `private`, não expostos)

| Função | Papel |
|---|---|
| `private.encryption_key() → text` | lê GUC `app.settings.encryption_key` (erro se ausente) |
| `private.hash_value(text) → text` | HMAC-SHA256 hex com a chave |
| `private.encrypt_value(text) → bytea` | `pgp_sym_encrypt` com a chave |
| `private.decrypt_value(bytea) → text` | `pgp_decrypt_encrypt` com a chave |
| `private.digits_only(text) → text` | remove não-dígitos |
| `private.is_valid_cpf(text) → boolean` | validação dos 2 dígitos verificadores |
| `private.is_valid_email(text) → boolean` | regex simples |
| `private.calculate_points(integer) → integer` | aplica `loyalty_rules` |
| `private.generate_card_number() → text` | `DR-XXXX-XXXX` |
| `private.audit_row() → trigger` | escrita append-only em `audit_log` |
| `private.deny_audit_mutation() → trigger` | bloqueia UPDATE/DELETE/TRUNCATE |
| `private.touch_updated_at() → trigger` | atualiza `updated_at` |
| `private.apply_purchase()` | BEFORE/AFTER INSERT em `purchases` |
| `private.apply_redemption()` | BEFORE/AFTER INSERT em `redemptions` + AFTER UPDATE (cancelamento) |
| `private.set_actor() → trigger` | preenche `registered_by`/`redeemed_by` com `auth.uid()` se nulo |
