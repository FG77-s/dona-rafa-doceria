# Especificação do Sistema de Fidelidade Digital - Dona Rafa Doceria

## 1. Visão Geral
Sistema de fidelidade digital que permite clientes registrarem cartões de fidelidade em carteiras digitais (Google Wallet e Apple Wallet) e utilizarem QR Codes para registro de compras no painel administrativo.

## 2. Funcionalidades Principais

### 2.1 Cadastro de Clientes
- Cadastro via email, telefone ou CPF
- Integração com Google e Apple para login (opcional)
- Validação de CPF com algoritmos de verificação
- Registro de endereço completo e CEP

### 2.2 Sistema de Fidelidade
- Cartões digitais com pontos acumuláveis
- Recompensas configuráveis por tipo de compra
- Histórico de movimentações com auditoria
- Cancelamento de compras incorretas com reembolso de pontos

### 2.3 Painel Administrativo
- Interface responsiva para registro de compras via QR Code
- Visualização de cartões de fidelidade dos clientes
- Histórico de transações e movimentações
- Configuração de recompensas e regras de negócio

### 2.4 Integrações com Carteiras Digitais
- Emissão de cartões via Google Wallet API (LoyaltyClass, LoyaltyObject)
- Emissão de passes via Apple PassKit (Pass Type ID, .pkpass)
- Atualização automática de cartões com novas recompensas
- Registro de dispositivos para validação de acesso

### 2.5 Segurança e Privacidade
- Dados sensíveis (CPF, endereço) criptografados em campo
- Autenticação de dois fatores para administração
- Controle de acesso por função (admin, gestor, operador)
- Logs de auditoria imutáveis para todas as operações

## 3. Fluxo de Uso

### 3.1 Cliente
1. Registra-se no sistema com email/telefone/CPF
2. Recebe cartão digital em carteira digital (Google/Apple)
3. Recebe QR Code para escaneamento no momento da compra
4. Ganha pontos automaticamente com cada compra
3.1. Pode resgatar pontos por recompensas definidas no painel

### 3.2 Administrador
1. Acessa painel administrativo via login seguro
2. Registra compras escaneando QR Code individual
2. Visualiza cartões de fidelidade dos clientes
3. Configura recompensas, limites e regras de negócio
4. Monitora transações e auditoria de operações

## 4. Requisitos Técnicos

### 4.1 Frontend
- React 18+ com Vite
- TypeScript strict mode
- PWA support
- Responsividade para mobile e desktop

### 4.2 Backend
- Node.js 20+
- Supabase (PostgreSQL + Auth + Edge Functions)
- REST API para frontend
- Webhooks para integração com carteiras digitais

### 4.3 Integrações Externas
- Google Wallet API (LoyaltyClass, LoyaltyObject)
- Apple PassKit (Pass Type ID, Certificados)
- QR Code scanner (via camera/webcam)

### 4.4 Segurança
- CORS configurado para domínios autorizados
- HTTPS obrigatório
- Tokens JWT com expiração curta
- Rate limiting para APIs

## 5. Estrutura de Dados (Modelo Inicial)

### 5.1 Tabelas Principais
- `customers`: dados pessoais do cliente
- `loyalty_cards`: cartões de fidelidade vinculados ao cliente
- `purchases`: transações registradas com QR Code
- `rewards`: tipos de recompensa configuráveis
- `redemptions`: uso de pontos por cartão
- `administrators`: usuários com acesso ao painel

### 5.2 Relacionamentos
- `customers` 1→N `loyalty_cards`
- `loyalty_cards` 1→N `purchases`
- `purchases` → `rewards` (via tipo de recompensa)
- `administrators` → `purchases` (registro de quem registrou)

## 6. Requisitos Não Funcionais

### 6.1 Desempenho
- Tempo de resposta < 500ms para operações CRUD
- Suportar 1000+ transações simultâneas

### 6.2 Escalabilidade
- Arquitetura modular para fácil escalabilidade
- Supabase Edge Functions para lógica de negócio

### 6.3 Segurança
- OWASP Top 10 compliance
- Criptografia de dados sensíveis
- Controle de acesso baseado em papéis

## 7. Cronograma de Desenvolvimento (8 Fases)

| Fase | Descrição | Duração Estimada |
|------|-----------|------------------|
| 1 | Planejamento e Preparação | 1 semana |
| 2 | Banco de Dados | 2 semanas |
| 3 | Cadastro Público | 2 semanas |
| 4 | Painel Administrativo | 3 semanas |
| 5 | Sistema de Fidelidade | 3 semanas |
| 6 | Carteiras Digitais | 3 semanas |
| 6 | Testes | 2 semanas |
| 7 | Publicação | 1 semana |

## 8. Riscos Técnicos

- Integração com Google/Apple Wallet APIs pode exigir processos de aprovação longos
- Gestão de tokens de acesso para APIs externas
- CORS e configuração de domínios para APIs externas
- LGPD compliance para armazenamento de dados pessoais

## 9. Próximos Passos

1. Criar constituição (já feita)
2. Definir especificação técnica detalhada
3. Iniciar desenvolvimento do banco de dados
4. Configurar ambiente de desenvolvimento local
5. Implementar login e cadastro básico

