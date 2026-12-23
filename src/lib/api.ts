import { getSupabase } from './supabase';
import type { RegistrationFields } from './validation';

export type RegisteredCard = {
  customer_id: string;
  card_id: string;
  card_number: string;
  qr_token: string;
  points_balance: number;
};

/** Erros conhecidos devolvidos pelas RPCs (mensagens em português do contrato). */
const FRIENDLY_ERRORS: Record<string, string> = {
  'consentimento LGPD obrigatório': 'É necessário aceitar a política de privacidade (LGPD).',
  'nome inválido': 'Informe seu nome completo.',
  'CPF inválido': 'CPF inválido. Confira os 11 dígitos.',
  'e-mail inválido': 'E-mail inválido.',
  'celular inválido': 'Celular inválido. Use DDD + número.',
  'CEP inválido': 'CEP inválido. Use o formato 00000-000.',
  'cliente já cadastrado para este CPF': 'Já existe um cartão cadastrado para este CPF.',
  'cliente já cadastrado para este e-mail': 'Já existe um cartão cadastrado para este e-mail.',
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function translateDbError(message: string | undefined, code?: string): string {
  if (!message) return 'Não foi possível concluir a operação. Tente novamente.';
  for (const [needle, friendly] of Object.entries(FRIENDLY_ERRORS)) {
    if (message.includes(needle)) return friendly;
  }
  if (code === '23505') return 'Registro já cadastrado.';
  return message;
}

export async function registerCustomer(fields: RegistrationFields): Promise<RegisteredCard> {
  const { data, error } = await getSupabase().rpc('register_customer', {
    p_full_name: fields.fullName.trim(),
    p_cpf: fields.cpf,
    p_email: fields.email.trim().toLowerCase(),
    p_phone: fields.phone,
    p_cep: fields.cep.trim(),
    p_consent: fields.consent,
  });

  if (error) {
    throw new ApiError(translateDbError(error.message, error.code), error.code);
  }
  return data as RegisteredCard;
}

export async function fetchActiveRewards(): Promise<
  Array<{ id: string; name: string; description: string | null; points_cost: number }>
> {
  const { data, error } = await getSupabase().rpc('list_active_rewards');
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return (data ?? []) as Array<{ id: string; name: string; description: string | null; points_cost: number }>;
}

export type PurchaseResult = {
  purchase_id: string;
  customer_id: string;
  amount_cents: number;
  points_awarded: number;
  points_balance: number;
  already_registered: boolean;
};

export async function registerPurchase(params: {
  qrToken: string;
  amountCents: number;
  idempotencyKey: string;
}): Promise<PurchaseResult> {
  const { data, error } = await getSupabase().rpc('admin_register_purchase', {
    p_qr_token: params.qrToken,
    p_amount_cents: params.amountCents,
    p_idempotency_key: params.idempotencyKey,
  });
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return data as PurchaseResult;
}

export async function fetchCustomerHistory(customerId: string): Promise<{
  customer_id: string;
  points_balance: number;
  entries: Array<{
    kind: string;
    at: string;
    points: number;
    amount_cents: number | null;
    status: string | null;
  }>;
}> {
  const { data, error } = await getSupabase().rpc('admin_list_customer_history', {
    p_customer_id: customerId,
  });
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return data as {
    customer_id: string;
    points_balance: number;
    entries: Array<{
      kind: string;
      at: string;
      points: number;
      amount_cents: number | null;
      status: string | null;
    }>;
  };
}

export type CustomerSummary = {
  id: string;
  full_name: string;
  cpf: string;
  email: string;
  phone: string;
  cep: string;
  points_balance: number;
  consent_at: string | null;
  created_at: string | null;
  card: {
    id: string;
    card_number: string;
    qr_token: string;
    status: string;
  };
};

export async function fetchCustomer(customerId: string): Promise<CustomerSummary> {
  const { data, error } = await getSupabase().rpc('admin_get_customer', {
    p_customer_id: customerId,
  });
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return data as CustomerSummary;
}

export type RedemptionResult = {
  redemption_id: string;
  customer_id: string;
  points_spent: number;
  points_balance: number;
  status: string;
  already_registered: boolean;
};

export async function redeemReward(params: {
  qrToken: string;
  rewardId: string;
  idempotencyKey: string;
}): Promise<RedemptionResult> {
  const { data, error } = await getSupabase().rpc('admin_redeem_reward', {
    p_qr_token: params.qrToken,
    p_reward_id: params.rewardId,
    p_idempotency_key: params.idempotencyKey,
  });
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return data as RedemptionResult;
}

export type WalletPass = {
  id: string;
  card_id: string;
  platform: 'google' | 'apple';
  external_id: string | null;
  status: 'pending' | 'issued' | 'revoked';
  issued_at: string | null;
  updated_at: string;
};

export async function fetchWalletPasses(cardId: string): Promise<WalletPass[]> {
  const { data, error } = await getSupabase()
    .from('wallet_passes')
    .select('*')
    .eq('card_id', cardId)
    .order('updated_at', { ascending: false });
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return (data ?? []) as WalletPass[];
}

export type WalletIssueResult = {
  platform: 'google' | 'apple';
  status: 'issued' | 'skipped' | 'error';
  external_id: string | null;
  save_url: string | null;
  message: string;
};

export async function issueWalletPass(params: {
  cardId: string;
  platform: 'google' | 'apple';
}): Promise<WalletIssueResult> {
  const { data, error } = await getSupabase().rpc('admin_issue_wallet_pass', {
    p_card_id: params.cardId,
    p_platform: params.platform,
  });
  if (error) throw new ApiError(translateDbError(error.message, error.code), error.code);
  return data as WalletIssueResult;
}
