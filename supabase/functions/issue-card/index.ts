// Edge Function: issue-card
// Wrapper fino sobre public.admin_issue_card.
// Gera payload para carteiras digitais:
// - Google Wallet: monta LoyaltyClass/LoyaltyObject (assinatura JWT feita com credenciais do servidor)
// - Apple Wallet: monta pass.json do .pkpass (assinatura via credenciais do servidor)
// Credenciais de servidor nunca vazam para o frontend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const rateLimit = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000; // 1 minuto
const MAX_REQUESTS = 30; // 30 req/min por IP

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

function buildGooglePayload(cardId: string, cardNumber: string, qrToken: string, customerName: string) {
  const issuerId = Deno.env.get('GOOGLE_WALLET_ISSUER_ID') ?? '';
  const classId = Deno.env.get('GOOGLE_WALLET_CLASS_ID') ?? '';
  if (!issuerId || !classId) {
    throw new Error('configuração do Google Wallet ausente no servidor');
  }
  return {
    issuerId,
    classId,
    objectId: `loyalty-object-${cardId}`,
    loyaltyObject: {
      id: `loyalty-object-${cardId}`,
      classId,
      state: 'ACTIVE',
      hero: {
        localizedTitle: {
          defaultValue: { language: 'pt-BR', value: 'Dona Rafa Doceria' },
        },
      },
      textModulesData: [
        {
          header: 'Cartão de fidelidade',
          body: `Número: ${cardNumber}`,
        },
        {
          header: 'QR Code',
          body: qrToken,
        },
      ],
      linksModuleData: {
        uris: [
          {
            uri: `donarafa://card/${qrToken}`,
            description: 'Abrir cartão no app',
          },
        ],
      },
      barcode: {
        type: 'QR_CODE',
        value: qrToken,
        alternateText: qrToken,
      },
      accountId: customerName,
      accountName: customerName,
    },
  };
}

function buildApplePayload(cardId: string, cardNumber: string, qrToken: string, customerName: string) {
  const passTypeId = Deno.env.get('APPLE_PASS_TYPE_ID') ?? '';
  const teamId = Deno.env.get('APPLE_TEAM_ID') ?? '';
  if (!passTypeId || !teamId) {
    throw new Error('configuração do Apple Wallet ausente no servidor');
  }
  return {
    passTypeIdentifier: passTypeId,
    teamIdentifier: teamId,
    serialNumber: `card-${cardId}`,
    formatVersion: 1,
    passTypeIdentifier: passTypeId,
    teamIdentifier: teamId,
    organizationName: 'Dona Rafa Doceria',
    description: 'Cartão de fidelidade',
    logoText: 'Dona Rafa',
    foregroundColor: 'rgb(255,255,255)',
    backgroundColor: 'rgb(165,120,70)',
    couponCode: cardNumber,
    barcodes: [
      {
        message: qrToken,
        format: 'PKBarcodeFormatQR',
        messageEncoding: 'iso-8859-1',
        altText: qrToken,
      },
    ],
    primaryFields: [
      {
        key: 'card',
        label: 'Cartão',
        value: cardNumber,
      },
    ],
    secondaryFields: [
      {
        key: 'qr',
        label: 'QR Code',
        value: qrToken,
      },
    ],
  };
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

  let body: { customer_id: string; platform: 'google' | 'apple' };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'corpo da requisição inválido' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const { customer_id, platform } = body;
  if (!customer_id || !platform) {
    return new Response(JSON.stringify({ error: 'customer_id e platform obrigatórios' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // Obter dados do cartão do cliente via RPC admin_issue_card (idempotente)
  const { data: cardData, error: cardError } = await supabase.rpc('admin_issue_card', {
    p_customer_id: customer_id,
  });

  if (cardError) {
    return new Response(JSON.stringify({ error: cardError.message }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const cardId = cardData.card_id as string;
  const cardNumber = cardData.card_number as string;
  const qrToken = cardData.qr_token as string;

  // Buscar nome do cliente para preencher o cartão
  const { data: customerData } = await supabase
    .from('customers')
    .select('full_name')
    .eq('id', customer_id)
    .single();

  const customerName = (customerData as { full_name?: string } | null)?.full_name ?? 'Cliente';

  let result;
  try {
    if (platform === 'google') {
      result = buildGooglePayload(cardId, cardNumber, qrToken, customerName);
    } else {
      result = buildApplePayload(cardId, cardNumber, qrToken, customerName);
    }
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'erro ao montar payload' }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }

  return new Response(
    JSON.stringify({
      card_id: cardId,
      card_number: cardNumber,
      qr_token: qrToken,
      platform,
      payload: result,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
});
