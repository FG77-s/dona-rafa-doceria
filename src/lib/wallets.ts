export type WalletPlatform = 'google' | 'apple';

export type WalletPassRecord = {
  id: string;
  card_id: string;
  platform: WalletPlatform;
  external_id: string | null;
  status: 'pending' | 'issued' | 'revoked';
  issued_at: string | null;
  updated_at: string;
};

export type WalletIssueResult = {
  platform: WalletPlatform;
  status: 'issued' | 'skipped' | 'error';
  external_id: string | null;
  save_url: string | null;
  message: string;
};

export type CustomerCardSummary = {
  card_id: string;
  card_number: string;
  qr_token: string;
  customer_id: string;
  full_name: string;
  points_balance: number;
  wallet_passes: WalletPassRecord[];
};

export type WalletConfig = {
  google: {
    issuerId: string;
    classId: string;
    serviceAccountEmail: string | null;
  };
  apple: {
    passTypeId: string | null;
    teamId: string | null;
  };
};

const DEFAULT_CONFIG: WalletConfig = {
  google: { issuerId: '', classId: '', serviceAccountEmail: null },
  apple: { passTypeId: null, teamId: null },
};

/**
 * Lê a configuração de carteiras das variáveis de ambiente.
 * Valores ausentes → emissão desabilitada (erro tratado graciosamente).
 */
export function loadWalletConfig(): WalletConfig {
  const cfg: WalletConfig = {
    google: {
      issuerId: (import.meta.env.VITE_GOOGLE_WALLET_ISSUER_ID ?? '').trim(),
      classId: (import.meta.env.VITE_GOOGLE_WALLET_CLASS_ID ?? '').trim(),
      serviceAccountEmail: (import.meta.env.VITE_GOOGLE_SERVICE_ACCOUNT_EMAIL ?? '').trim() || null,
    },
    apple: {
      passTypeId: (import.meta.env.VITE_APPLE_PASS_TYPE_ID ?? '').trim() || null,
      teamId: (import.meta.env.VITE_APPLE_TEAM_ID ?? '').trim() || null,
    },
  };
  return cfg;
}

/**
 * Monta o payload do LoyaltyClass para o Google Wallet API.
 * Deve ser enviado para POST https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass
 * (via Edge Function com service account — nunca no frontend).
 */
export function buildGoogleLoyaltyClass(params: {
  issuerId: string;
  classSuffix: string;
  issuerName: string;
  programName: string;
}) {
  const classId = `${params.issuerId}.${params.classSuffix}`;
  return {
    id: classId,
    issuerName: params.issuerName,
    programName: params.programName,
    reviewStatus: 'UNDER_REVIEW' as const,
    localizableStrings: {
      localizedText: [{ language: 'pt-BR', value: params.programName }],
    },
    textModulesData: [{ header: 'Como usar', body: 'Apresente este cartão no caixa para acumular pontos.' }],
  };
}

/**
 * Monta o payload do LoyaltyObject para o Google Wallet API.
 * Deve ser enviado para POST https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject
 * (via Edge Function com service account — nunca no frontend).
 */
export function buildGoogleLoyaltyObject(params: {
  issuerId: string;
  objectSuffix: string;
  classId: string;
  cardNumber: string;
  qrToken: string;
  customerName: string;
  pointsBalance: number;
}) {
  return {
    id: `${params.issuerId}.${params.objectSuffix}`,
    classId: params.classId,
    state: 'ACTIVE' as const,
    accountId: params.cardNumber,
    accountName: params.customerName,
    loyaltyPoints: {
      label: 'Pontos',
      type: 'standard',
      balance: { int: params.pointsBalance },
    },
    barcode: {
      type: 'QR_CODE',
      value: params.qrToken,
      alternateText: params.qrToken,
    },
    textModulesData: [{ header: 'Cartão', body: params.cardNumber }],
    linksModuleData: {
      uris: [{ uri: `donarafa://card/${params.qrToken}`, description: 'Abrir no app Dona Rafa' }],
    },
  };
}

/**
 * Gera a URL de "Add to Google Wallet" assinada com JWT.
 * O JWT deve ser assinado com a chave privada da service account (no backend/Edge Function).
 * Esta função monta apenas a estrutura; a assinatura fica para o servidor.
 */
export function buildGoogleSaveUrl(params: { issuerId: string; objectId: string; jwt: string }): string {
  return `https://pay.google.com/gp/v/save/${params.jwt}`;
}

/**
 * Monta o conteúdo do pass.json para Apple PassKit.
 * Deve ser assinado com certificado Apple e empacotado como .pkpass (no backend).
 */
export function buildApplePassJson(params: {
  passTypeId: string;
  teamIdentifier: string;
  serialNumber: string;
  cardNumber: string;
  customerName: string;
  pointsBalance: number;
  qrToken: string;
}) {
  return {
    passTypeIdentifier: params.passTypeId,
    teamIdentifier: params.teamIdentifier,
    serialNumber: params.serialNumber,
    formatVersion: 1,
    webServiceURL: `https://api.donarafa.com/v1/passes`,
    authenticationToken: params.qrToken,
    barcode: {
      message: params.qrToken,
      format: 'PKBarcodeFormatQR',
      messageEncoding: 'iso-8859-1',
    },
    logoText: 'Dona Rafa Doceria',
    organizationName: 'Dona Rafa',
    description: 'Cartão de fidelidade',
    foregroundColor: 'rgb(255,255,255)',
    backgroundColor: 'rgb(176,92,40)',
    couponCode: params.cardNumber,
    primaryFields: [
      {
        key: 'points',
        label: 'Pontos',
        value: String(params.pointsBalance),
      },
    ],
    secondaryFields: [
      {
        key: 'card',
        label: 'Cartão',
        value: params.cardNumber,
      },
    ],
  };
}

/**
 * Verifica se a emissão de carteiras está configurada para uma plataforma.
 */
export function isWalletConfigured(cfg: WalletConfig, platform: WalletPlatform): boolean {
  if (platform === 'google') {
    return Boolean(cfg.google.issuerId && cfg.google.classId && cfg.google.serviceAccountEmail);
  }
  return Boolean(cfg.apple.passTypeId && cfg.apple.teamId);
}

/**
 * Formata mensagem de erro para exibição ao administrador.
 */
export function walletErrorMessage(platform: WalletPlatform, cfg: WalletConfig): string {
  const name = platform === 'google' ? 'Google Wallet' : 'Apple Wallet';
  if (!isWalletConfigured(cfg, platform)) {
    return `${name} não configurado. Defina as variáveis de ambiente correspondentes no .env`;
  }
  return `${name} indisponível no momento.`;
}
