#!/usr/bin/env node
// scripts/setup-encryption-key.mjs
// Gera uma ENCRYPTION_KEY aleatória e configura no banco local Supabase/PGlite.
// Uso:
//   node scripts/setup-encryption-key.mjs          // mostra a chave gerada
//   node scripts/setup-encryption-key.mjs --apply  // aplica no banco via psql

import { execSync } from 'child_process';
import crypto from 'crypto';

const KEY_LENGTH = 48; // bytes

function generateKey() {
  return crypto.randomBytes(KEY_LENGTH).toString('base64url');
}

function showUsage() {
  console.log(`
Uso:
  node scripts/setup-encryption-key.mjs        # gera e exibe a chave (não aplica)
  node scripts/setup-encryption-key.mjs --apply # gera e aplica no banco local

Variáveis necessárias (defina antes de rodar --apply):
  DATABASE_URL  ex: postgres://postgres:postgres@127.0.0.1:54322/postgres
`);
}

async function main() {
  const apply = process.argv.includes('--apply');
  const key = generateKey();

  console.log(`ENCRYPTION_KEY=${key}`);
  console.log('');

  if (!apply) {
    console.log('Adicione a linha acima ao seu .env (não commite).');
    console.log('Para aplicar no banco local: node scripts/setup-encryption-key.mjs --apply');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('ERRO: DATABASE_URL não definida.');
    showUsage();
    process.exit(1);
  }

  try {
    execSync(
      `psql "${databaseUrl}" -c "ALTER DATABASE postgres SET app.settings.encryption_key = '${key}';"`,
      { stdio: 'inherit' },
    );
    console.log('\nChave aplicada no banco com sucesso.');
    console.log('Reinicie o Supabase local (supabase start) para que a alteração tenha efeito.');
  } catch (err) {
    console.error('ERRO ao aplicar a chave no banco:', err.message);
    process.exit(1);
  }
}

main();
