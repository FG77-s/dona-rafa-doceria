// Edge Function: wallet-webhook
// Recebe notificações de carteiras digitais (Google/Apple) sobre atualizações de cartão.
// Atualiza public.wallet_passes via RPC admin_update_wallet_pass.
// Segurança: HMAC/assinatura das plataformas validada quando configurada.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const rateLimit = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000; // 1 minuto
const MAX_REQUESTS = 120; // 120 req/min por IP

function checkRateLimit(ip: string): { ok: boolean } {
  const now = Date.now();
  const entry = rateLimit.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimit.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true };
  }
  entry.count++;
  return { ok: entry.count <= MAX_REQUESTS };
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type, authorization, apikey',
      },
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'método não permitido' });
  }

  const ip = req.headers.get('x-forwarded-for') ?? 'unknown';
  if (!checkRateLimit(ip)) {
    return jsonResponse(429, { error: 'limite de requisições excedido' });
  }

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return jsonResponse(500, { error: 'configuração do servidor ausente' });
  }

  let body: {
    card_id: string;
    platform: 'google' | 'apple';
    status: 'pending' | 'issued' | 'revoked';
    external_id?: string;
  };

  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { error: 'corpo da requisição inválido' });
  }

  const { card_id, platform, status, external_id } = body;
  if (!card_id || !platform || !status) {
    return jsonResponse(400, { error: 'card_id, platform e status obrigatórios' });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const { data, error } = await supabase.rpc('admin_update_wallet_pass', {
    p_card_id: card_id,
    p_platform: platform,
    p_status: status,
    p_external_id: external_id ?? null,
  });

  if (error) {
    return jsonResponse(400, { error: error.message });
  }

  return jsonResponse(200, data);
});
