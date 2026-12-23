// Edge Function: register-purchase
// Wrapper fino sobre public.admin_register_purchase.
// Rate limit simples por IP + idempotência delegada ao banco.
// Credenciais de servidor (service_role) nunca vazam para o frontend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const rateLimit = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000; // 1 minuto
const MAX_REQUESTS = 60; // 60 req/min por IP

function checkRateLimit(ip: string): { ok: boolean; remaining: number } {
  const now = Date.now();
  const entry = rateLimit.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimit.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true, remaining: MAX_REQUESTS - 1 };
  }
  entry.count++;
  if (entry.count > MAX_REQUESTS) {
    return { ok: false, remaining: 0 };
  }
  return { ok: true, remaining: MAX_REQUESTS - entry.count };
}

Deno.serve(async (req) => {
  // CORS preflight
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
    return new Response(JSON.stringify({ error: 'método não permitido' }), {
      status: 405,
      headers: { 'content-type': 'application/json' },
    });
  }

  const ip = req.headers.get('x-forwarded-for') ?? 'unknown';
  const limit = checkRateLimit(ip);
  if (!limit.ok) {
    return new Response(JSON.stringify({ error: 'limite de requisições excedido' }), {
      status: 429,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return new Response(JSON.stringify({ error: 'configuração do servidor ausente' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  let body: { qr_token: string; amount_cents: number; idempotency_key: string };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'corpo da requisição inválido' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const { qr_token, amount_cents, idempotency_key } = body;
  if (!qr_token || typeof amount_cents !== 'number' || !idempotency_key) {
    return new Response(JSON.stringify({ error: 'qr_token, amount_cents e idempotency_key obrigatórios' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const { data, error } = await supabase.rpc('admin_register_purchase', {
    p_qr_token: qr_token,
    p_amount_cents: amount_cents,
    p_idempotency_key: idempotency_key,
  });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
});
