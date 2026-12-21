# Contract — QR Code do Cartão

**Feature**: `001-fidelidade-core`

## Conteúdo

O QR Code do cartão de fidelidade carrega **somente** o `qr_token` do cartão:

```
550e8400-e29b-41d4-a716-446655440000
```

UUID v4 em minúsculas, 36 caracteres. Sem JSON, sem assinatura, sem dados pessoais.

O scanner (painel admin) deve aceitar, em ordem:
1. UUID cru (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`, case-insensitive).
2. Prefixo de URI `donarafa://card/<uuid>` (e `https://card.donarafa.app/<uuid>` se um dia houver link curto) — extrair o UUID.

Qualquer outra coisa → `QR Code inválido`.

## Geração e renderização (frontend)

- Conteúdo lido de `loyalty_cards.qr_token` (via RPC admin ou página do cliente).
- Renderizar como QR nível de correção **M**, quiet zone de 4 módulos, mínimo 256×256 px no cartão digital.
- Para impressão em papel do cartão físico: mínimo 2,5 cm × 2,5 cm, alto contraste (preto sobre branco, sem logo no centro).

## Ciclo de vida

| Evento | Efeito no token |
|---|---|
| `register_customer` | cria cartão + token |
| `admin_issue_card` (cliente sem cartão ativo) | cria cartão + token |
| `admin_rotate_qr_token` | gera novo UUID; o anterior deixa de existir na tabela |
| `status = 'revoked'` | qualquer compra com o token → `cartão revogado` |

Token antigo após rotação → `QR Code inválido` (o valor não consta mais em `loyalty_cards.qr_token`). Compras já registradas guardam `purchases.qr_token` como rastro histórico — não são afetadas.

## Segurança

- Token é bearer credential: quem tem o QR registra compras. Por isso a RPC de compra é **admin-only** — o cliente não consegue auto-atribuir pontos.
- Sem PII no QR (LGPD: QR pode ser fotografado).
- O scanner deve registrar `idempotency_key = sha256(qr_token + amount_cents + timestamp_janela)` ou um UUID por leitura para evitar duplo toque.
