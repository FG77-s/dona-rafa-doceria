# Data Model — 001 Fidelidade Core

**Feature**: `001-fidelidade-core` | **Banco**: PostgreSQL (Supabase) | **Schema**: `public` + `private` (helpers)

## Diagrama (relações)

```
administrators(id → auth.users)
      │  registered_by / updated_by / redeemed_by
customers 1───1 loyalty_cards 1───N wallet_passes
   │               │
   │ 1───N purchases (card_id, token usado, idempotency_key UNIQUE)
   │ 1───N redemptions ───N───1 rewards
   │
   └── points_balance (cache) ← triggers de purchases / redemptions

loyalty_rules (linha única: cents_per_point, min_purchase_cents)
audit_log (append-only, escrita apenas por trigger)
```

## Enums

| Tipo | Valores |
|---|---|
| `admin_role` | `owner`, `staff` |
| `card_status` | `active`, `revoked` |
| `wallet_platform` | `google`, `apple` |
| `wallet_pass_status` | `pending`, `issued`, `revoked` |
| `redemption_status` | `pending`, `fulfilled`, `cancelled` |

## Tabelas

### `customers`
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `full_name` | text NOT NULL | 2–120 chars após trim |
| `cpf_hash` | text NOT NULL UNIQUE | HMAC-SHA256 do CPF (só dígitos) |
| `cpf_enc` | bytea NOT NULL | `pgp_sym_encrypt(cpf, chave)` |
| `email_hash` | text NOT NULL UNIQUE | HMAC-SHA256 do e-mail lowercase/trim |
| `email_enc` | bytea NOT NULL | cifrado |
| `phone_hash` | text NOT NULL | HMAC-SHA256 do celular (só dígitos) |
| `phone_enc` | bytea NOT NULL | cifrado |
| `cep` | text NOT NULL | CHECK `^[0-9]{5}-?[0-9]{3}$` |
| `consent_at` | timestamptz NOT NULL | LGPD — obrigatório |
| `points_balance` | integer NOT NULL DEFAULT 0 | CHECK `>= 0` |
| `created_at`, `updated_at` | timestamptz NOT NULL | trigger de `updated_at` |

Índices: `cpf_hash`, `email_hash` (UNIQUE), `phone_hash`, `created_at DESC`.

### `loyalty_cards`
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK | |
| `customer_id` | uuid NOT NULL UNIQUE → `customers(id)` ON DELETE RESTRICT | 1 cartão por cliente |
| `card_number` | text NOT NULL UNIQUE | formato `DR-XXXX-XXXX` (base32 maiúsculo) |
| `qr_token` | uuid NOT NULL UNIQUE DEFAULT `gen_random_uuid()` | conteúdo do QR |
| `status` | `card_status` NOT NULL DEFAULT `active` | |
| `issued_at`, `revoked_at`, `updated_at` | timestamptz | |

### `wallet_passes` (preparação para feature 002)
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK | |
| `card_id` | uuid NOT NULL → `loyalty_cards(id)` ON DELETE CASCADE | |
| `platform` | `wallet_platform` NOT NULL | |
| `external_id` | text | object id Google / serial Apple |
| `status` | `wallet_pass_status` NOT NULL DEFAULT `pending` | |
| `issued_at`, `updated_at` | timestamptz | UNIQUE(`card_id`, `platform`) |

### `purchases`
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK | |
| `customer_id` | uuid NOT NULL → `customers(id)` | preenchido pela RPC via QR |
| `card_id` | uuid → `loyalty_cards(id)` | |
| `qr_token` | uuid | token usado (rastro mesmo após rotação) |
| `amount_cents` | integer NOT NULL CHECK `> 0` | |
| `points_awarded` | integer NOT NULL CHECK `>= 0` | calculado por trigger BEFORE INSERT |
| `idempotency_key` | text NOT NULL UNIQUE | |
| `registered_by` | uuid → `administrators(id)` | |
| `registered_at` | timestamptz NOT NULL DEFAULT now() | |

Índices: `(customer_id, registered_at DESC)`, `registered_at DESC`.

### `rewards`
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK | |
| `name` | text NOT NULL | 2–120 chars |
| `description` | text | |
| `points_cost` | integer NOT NULL CHECK `> 0` | |
| `active` | boolean NOT NULL DEFAULT true | |
| `created_at`, `updated_at` | timestamptz | |

### `redemptions`
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK | |
| `customer_id` | uuid NOT NULL → `customers(id)` | |
| `reward_id` | uuid NOT NULL → `rewards(id)` | |
| `points_spent` | integer NOT NULL CHECK `> 0` | snapshot de `points_cost` |
| `status` | `redemption_status` NOT NULL DEFAULT `pending` | |
| `idempotency_key` | text NOT NULL UNIQUE | |
| `redeemed_by` | uuid → `administrators(id)` | |
| `redeemed_at` | timestamptz NOT NULL DEFAULT now() | |
| `cancelled_at` | timestamptz | |

### `administrators`
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | uuid PK → `auth.users(id)` ON DELETE CASCADE | |
| `email` | text NOT NULL | |
| `role` | `admin_role` NOT NULL DEFAULT `staff` | |
| `active` | boolean NOT NULL DEFAULT true | |
| `created_at` | timestamptz NOT NULL DEFAULT now() | |

### `loyalty_rules` (singleton)
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | boolean PK DEFAULT true CHECK `id` | garante 1 linha |
| `cents_per_point` | integer NOT NULL DEFAULT 500 CHECK `> 0` | |
| `min_purchase_cents` | integer NOT NULL DEFAULT 0 CHECK `>= 0` | |
| `updated_at` | timestamptz NOT NULL DEFAULT now() | |

### `audit_log` (append-only)
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | bigint IDENTITY PK | |
| `occurred_at` | timestamptz NOT NULL DEFAULT now() | |
| `actor_id` | uuid | `auth.uid()` ou `app.actor_id` |
| `actor_role` | text NOT NULL DEFAULT `'system'` | |
| `table_name` | text NOT NULL | |
| `record_id` | text NOT NULL | |
| `action` | text NOT NULL CHECK IN (`INSERT`,`UPDATE`,`DELETE`) | |
| `old_data`, `new_data` | jsonb | `*_enc` substituído por `"[ciphertext]"` |
| `request_id` | text | `app.request_id` (opcional) |

Índices: `(table_name, record_id)`, `occurred_at DESC`.

## Invariantes garantidas no banco

1. `points_balance >= 0` sempre; débito só ocorre se saldo suficiente (senão exceção `saldo insuficiente`).
2. `points_awarded` e `points_spent` são calculados/exigidos pelo banco; cliente não injeta valor.
3. Compra: `points_balance += points_awarded` no AFTER INSERT.
4. Resgate: `points_balance -= points_spent` no AFTER INSERT; cancelamento (`status → cancelled`) devolve pontos uma única vez (`cancelled_at IS NULL` guard).
5. `idempotency_key` repetido → devolve registro existente, sem novo lançamento.
6. `audit_log` não aceita UPDATE/DELETE/TRUNCATE (trigger + REVOKE).
7. `customers` nunca guarda CPF/e-mail/celular em texto plano.
8. 1 cliente = 1 cartão; 1 cartão = 1 `qr_token` válido por vez.
