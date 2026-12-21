# Feature Specification: Sistema de Fidelidade Digital Dona Rafa Doceria

**Feature Branch**: `001-fidelidade-core`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "Sistema de fidelidade digital Dona Rafa - Cadastro de clientes, cartões, compras via QR Code e carteiras digitais"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cadastro de cliente com dados pessoais (Priority: P1)

Clientes devem poder se cadastrar informando nome completo, CPF, e-mail, celular e CEP, com validação de CPF e armazenamento seguro dos dados.

**Why this priority**: Base para todas as funcionalidades da fidelidade.

**Independent Test**: Pode ser testado com um formulário de cadastro e verificação dos dados no banco.

**Acceptance Scenarios**:

1. **Given** formulário vazio, **When** cliente preenche dados válidos e envia, **Then** registro é criado com sucesso e dados aparecem no cliente.
2. **Given** CPF inválido, **When** cliente envia CPF mal formatado, **Then** erro de validação é exibido.

---

### User Story 2 - Emissão de cartão de fidelidade em carteiras digitais (Priority: P1)

O sistema deve permitir que clientes emitam cartões de fidelidade em Google Wallet e Apple Wallet.

**Why this priority**: Diferencial principal do produto.

**Independent Test**: Pode ser testado com uma API que emite o cartão.

**Acceptance Scenarios**:

1. **Given** cliente com cartão configurado, **When** solicitar emissão, **Then** cartão aparece nas duas carteiras.
2. **Given** cliente sem carteira configurada, **When** solicitar emissão, **Then** solicitação é feita para ambas.

---

### User Story 3 - Registro de compra via QR Code (Priority: P2)

Administrador deve poder registrar compras escaneando QR Code individuais, vinculando a compra ao cliente correto.

**Why this priority**: Núcleo do sistema de fidelidade.

**Independent Test**: Pode ser testado com um QR Code válido e um endpoint de registro.

**Acceptance Scenarios**:

1. **Given** QR Code válido, **When** administrador escaneia, **Then** compra é registrada com o cliente associado.
2. **Given** QR Code inválido, **When** escaneia, **Then** erro é exibido.

---

### User Story 4 - Acumulação de pontos por compra (Priority: P1)

Cada compra deve gerar pontos para o cliente conforme regras configuradas.

**Why this priority**: Essencial para o sistema de recompensas.

**Independent Test**: Pode ser testado com uma compra e verificação dos pontos.

**Acceptance Scenarios**:

1. **Given** compra de R$ 50, **When** registrada, **Then** cliente recebe pontos correspondentes (ex: 1 ponto por R$ 5).
2. **Given** compra de R$ 10, **When** registrada, **Then** cliente recebe 2 pontos.

---

### User Story 5 - Histórico de movimentações (Priority: P2)

O sistema deve manter histórico imutável de todas as transações, com auditoria.

**Why this priority**: Exigência LGPD.

**Independent Test**: Pode ser testado inspecionando o banco de dados.

**Acceptance Scenarios**:

1. **Given** várias movimentações, **When** consulta, **Then** todas são listadas em ordem cronológica.

---

## Requirements

### Functional Requirements
1. RF-01: Registro de cliente com validação de CPF.
2. RF-02: Emissão de cartão em Google Wallet e Apple Wallet.
3. RF-03: Registro de compras via QR Code.
4. RF-04: Acumulação de pontos por compra.
5. RF-05: Histórico de transações imutável.

### Non-Functional Requirements
- NFR-01: Tipo de dados sensíveis criptografados em campo.
- NFR-02: APIs com autenticação JWT.
- NFR-03: Build front-end deve funcionar com Vite.

## Out of Scope

- Implementação da API de carteiras digitais (próxima feature).
- Integração com serviços de delivery.

