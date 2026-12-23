#!/usr/bin/env node
// Harness de validação das migrations — PostgreSQL real (PGlite/WASM + pgcrypto)
// Sem Docker, emulando o ambiente Supabase (roles, auth.uid(), GUCs).
//
// Uso: npm run db:validate
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
const ENCRYPTION_KEY = 'dev-key-dona-rafa-nao-usar-em-producao-0123456789';

const db = new PGlite({ extensions: { pgcrypto } });
await db.waitReady;

// ───────────────────────── bootstrap Supabase ─────────────────────────
await db.exec(`
  do $$
  begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
      create role anon nologin noinherit;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then
      create role authenticated nologin noinherit;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then
      create role service_role nologin noinherit bypassrls;
    end if;
  end $$;

  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key, email text);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
`);
await db.query("select set_config('app.settings.encryption_key', $1, false)", [ENCRYPTION_KEY]);

// ───────────────────────── aplicar migrations ─────────────────────────
const files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();
if (files.length === 0) {
  console.error('Nenhuma migration encontrada em supabase/migrations');
  process.exit(1);
}
for (const file of files) {
  const sqlText = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  try {
    await db.exec(sqlText);
    console.log(`  applied ${file}`);
  } catch (err) {
    console.error(`\nFAIL ao aplicar ${file}: ${err.message}`);
    process.exit(1);
  }
}

// ───────────────────────── helpers de sessão ─────────────────────────
async function resetSession() {
  await db.exec('RESET ROLE;');
  await db.query(
    `select set_config('request.jwt.claim.sub', '', false),
            set_config('request.jwt.claim.role', '', false),
            set_config('app.actor_id', '', false)`,
  );
}

async function actAs(role, claims = {}) {
  await resetSession();
  for (const [k, v] of Object.entries(claims)) {
    await db.query('select set_config($1, $2, false)', [k, v]);
  }
  if (role) await db.exec(`SET ROLE ${role};`);
}

async function one(sqlText, params = []) {
  const res = await db.query(sqlText, params);
  return res.rows[0];
}

async function expectError(fn, substr) {
  let threw = false;
  try {
    await fn();
  } catch (err) {
    threw = true;
    const msg = String(err.message ?? err);
    if (!msg.toLowerCase().includes(substr.toLowerCase())) {
      throw new Error(`erro inesperado: "${msg}" (esperado conter "${substr}")`);
    }
  }
  if (!threw) throw new Error(`esperava erro contendo "${substr}", mas passou`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ───────────────────────── fixtures ─────────────────────────
const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const STAFF_ID = '22222222-2222-4222-8222-222222222222';
await resetSession();
await one(`insert into auth.users (id, email) values ($1, 'rafa@donarafa.test')`, [ADMIN_ID]);
await one(`insert into auth.users (id, email) values ($1, 'staff@donarafa.test')`, [STAFF_ID]);
await one(`insert into public.administrators (id, email, role) values ($1, 'rafa@donarafa.test', 'owner')`, [
  ADMIN_ID,
]);
// convidado autenticado sem registro em administrators (deve ser negado)
await one(
  `insert into auth.users (id, email) values ('33333333-3333-4333-8333-333333333333', 'convidado@donarafa.test')`,
);

const VALID_CPF = '52998224725';
const VALID_CPF_B = '11144477735';
const state = {};

// ───────────────────────── cenários ─────────────────────────
const results = [];

async function scenario(name, fn) {
  try {
    await resetSession();
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err: err.message });
    console.log(`  FAIL  ${name} — ${err.message}`);
  }
}

await scenario('registro válido (anon) cria cliente + cartão', async () => {
  await actAs('anon');
  const row = await one(
    `select public.register_customer('Maria da Silva', '529.982.247-25', 'Maria@Example.com', '(11) 98765-4321', '01310-100', true) as r`,
  );
  const r = row.r;
  state.customerId = r.customer_id;
  state.cardId = r.card_id;
  state.qrToken = r.qr_token;
  assert(r.card_number.match(/^DR-[A-Z0-9]{4}-[A-Z0-9]{4}$/), 'card_number fora do padrão: ' + r.card_number);
  assert(r.points_balance === 0, 'saldo inicial deve ser 0');
  assert(r.qr_token.match(/^[0-9a-f-]{36}$/), 'qr_token inválido');
});

await scenario('PII não é armazenada em texto plano', async () => {
  await actAs(null);
  const c = await one(
    `select cpf_enc, email_enc, phone_enc, cpf_hash, email_hash from public.customers where id = $1`,
    [state.customerId],
  );
  const rawCpf = Buffer.from(c.cpf_enc).toString('latin1');
  assert(!rawCpf.includes(VALID_CPF), 'CPF em texto plano encontrado no bytea!');
  assert(c.cpf_hash.length === 64, 'cpf_hash deve ser sha256 hex');
  const dec = await one(
    `select private.decrypt_value(cpf_enc) as cpf, private.decrypt_value(email_enc) as email from public.customers where id = $1`,
    [state.customerId],
  );
  assert(dec.cpf === VALID_CPF, 'decrypt do CPF não confere: ' + dec.cpf);
  assert(dec.email === 'maria@example.com', 'e-mail deve ser normalizado lowercase: ' + dec.email);
});

await scenario('consentimento LGPD obrigatório', async () => {
  await actAs('anon');
  await expectError(
    () =>
      one(
        `select public.register_customer('João Teste', '${VALID_CPF_B}', 'joao@test.com', '11999999999', '01310100', false)`,
      ),
    'consentimento',
  );
});

await scenario('CPF inválido é rejeitado', async () => {
  await actAs('anon');
  await expectError(
    () =>
      one(
        `select public.register_customer('Pedro Teste', '123.456.789-00', 'pedro@test.com', '11999999999', '01310-100', true)`,
      ),
    'CPF inválido',
  );
});

await scenario('CPF duplicado é rejeitado', async () => {
  await actAs('anon');
  await expectError(
    () =>
      one(
        `select public.register_customer('Outra Pessoa', '${VALID_CPF}', 'outra@test.com', '11988887777', '01310-100', true)`,
      ),
    'CPF',
  );
});

await scenario('anon não tem SELECT em customers', async () => {
  await actAs('anon');
  await expectError(() => db.query('select * from public.customers'), 'permission denied');
});

await scenario('authenticated não-admin vê 0 clientes (RLS)', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': STAFF_ID });
  const r = await one('select count(*)::int as n from public.customers');
  assert(r.n === 0, `RLS vazou: ${r.n} linhas visíveis`);
  const a = await one('select count(*)::int as n from public.audit_log');
  assert(a.n === 0, `RLS vazou audit_log: ${a.n} linhas`);
  const p = await one('select count(*)::int as n from public.purchases');
  assert(p.n === 0, `RLS vazou purchases: ${p.n} linhas`);
});

await scenario('não-admin não executa RPC administrativa', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': STAFF_ID });
  await expectError(() => one('select public.admin_get_customer($1)', [state.customerId]), 'acesso negado');
});

await scenario('admin decifra dados do cliente', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = await one('select public.admin_get_customer($1) as c', [state.customerId]);
  assert(r.c.cpf === '529.982.247-25', 'CPF formatado incorreto: ' + r.c.cpf);
  assert(r.c.email === 'maria@example.com', 'email incorreto');
  assert(r.c.phone === '11987654321', 'phone incorreto: ' + r.c.phone);
  assert(r.c.card.qr_token === state.qrToken, 'qr_token divergente');
});

await scenario('admin_list_purchases e catálogo público de recompensas', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const list0 = await one('select public.admin_list_purchases(null, 50, null) as r');
  assert(
    Array.isArray(list0.r.purchases) && list0.r.purchases.length === 0,
    'lista inicial deveria estar vazia',
  );
  await actAs('anon');
  const rewards0 = await one('select public.list_active_rewards() as r');
  assert(Array.isArray(rewards0.r) && rewards0.r.length === 0, 'catálogo inicial deveria estar vazio');
});

await scenario('compra de R$ 50 gera 10 pontos e saldo 10', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = (await one(`select public.admin_register_purchase($1, 5000, 'compra-001') as r`, [state.qrToken]))
    .r;
  assert(r.points_awarded === 10, 'pontos esperados 10, veio ' + r.points_awarded);
  assert(r.points_balance === 10, 'saldo esperado 10, veio ' + r.points_balance);
  assert(r.already_registered === false, 'não deveria ser duplicata');
  state.purchaseId = r.purchase_id;
});

await scenario('idempotência: mesma chave não duplica pontos', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = (await one(`select public.admin_register_purchase($1, 5000, 'compra-001') as r`, [state.qrToken]))
    .r;
  assert(r.already_registered === true, 'deveria marcar already_registered');
  assert(r.purchase_id === state.purchaseId, 'deveria devolver o mesmo purchase_id');
  assert(r.points_balance === 10, 'saldo não pode mudar: ' + r.points_balance);
  const n = await one('select count(*)::int as n from public.purchases');
  assert(n.n === 1, 'deveria existir exatamente 1 compra');
});

await scenario('compra de R$ 10 gera 2 pontos (regra 1 ponto / R$ 5)', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = (await one(`select public.admin_register_purchase($1, 1000, 'compra-002') as r`, [state.qrToken]))
    .r;
  assert(r.points_awarded === 2, 'pontos esperados 2, veio ' + r.points_awarded);
  assert(r.points_balance === 12, 'saldo esperado 12, veio ' + r.points_balance);
});

await scenario('QR inválido e valor inválido são rejeitados', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  await expectError(
    () =>
      one(`select public.admin_register_purchase('99999999-9999-4999-8999-999999999999', 1000, 'compra-x')`),
    'QR Code inválido',
  );
  await expectError(
    () => one(`select public.admin_register_purchase($1, 0, 'compra-y')`, [state.qrToken]),
    'maior que zero',
  );
  await expectError(
    () => one(`select public.admin_register_purchase($1, 1000, '  ')`, [state.qrToken]),
    'idempotency_key',
  );
});

await scenario('resgate de recompensa debita pontos e respeita saldo', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const reward = (
    await one(`select public.admin_create_reward('Brigadeiro grátis', 'Um brigadeiro', 10) as r`)
  ).r;
  state.rewardId = reward.id;
  const r = (
    await one(`select public.admin_redeem_reward($1, $2, 'resgate-001') as r`, [state.qrToken, reward.id])
  ).r;
  assert(r.points_spent === 10, 'pontos gastos esperados 10, veio ' + r.points_spent);
  assert(r.points_balance === 2, 'saldo esperado 2, veio ' + r.points_balance);
  state.redemptionId = r.redemption_id;

  const dup = (
    await one(`select public.admin_redeem_reward($1, $2, 'resgate-001') as r`, [state.qrToken, reward.id])
  ).r;
  assert(
    dup.already_registered === true && dup.redemption_id === r.redemption_id,
    'idempotência do resgate falhou',
  );

  await expectError(
    () => one(`select public.admin_redeem_reward($1, $2, 'resgate-002') as r`, [state.qrToken, reward.id]),
    'saldo insuficiente',
  );
});

await scenario('cancelar resgate devolve pontos uma única vez', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = (await one('select public.admin_cancel_redemption($1) as r', [state.redemptionId])).r;
  assert(r.points_refunded === 10, 'devolução esperada 10, veio ' + r.points_refunded);
  assert(r.points_balance === 12, 'saldo esperado 12, veio ' + r.points_balance);
  const again = (await one('select public.admin_cancel_redemption($1) as r', [state.redemptionId])).r;
  assert(again.already_cancelled === true, 'segundo cancelamento deve ser idempotente');
  assert(again.points_balance === 12, 'não pode devolver duas vezes');
});

await scenario('histórico cronológico do cliente', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const h = (await one('select public.admin_list_customer_history($1) as r', [state.customerId])).r;
  assert(h.entries.length === 3, 'esperava 3 entradas (2 compras + 1 resgate), veio ' + h.entries.length);
  const times = h.entries.map((e) => e.at);
  assert(
    times.every((t, i) => i === 0 || t >= times[i - 1]),
    'entradas fora de ordem cronológica',
  );
  assert(h.points_balance === 12, 'saldo do histórico incorreto');
});

await scenario('rotação de QR invalida token anterior', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const old = state.qrToken;
  const r = (await one('select public.admin_rotate_qr_token($1) as r', [state.customerId])).r;
  assert(r.qr_token !== old, 'token deveria mudar');
  state.qrToken = r.qr_token;
  await expectError(
    () => one(`select public.admin_register_purchase($1, 500, 'compra-old-token')`, [old]),
    'QR Code inválido',
  );
  const ok = (
    await one(`select public.admin_register_purchase($1, 500, 'compra-new-token') as r`, [state.qrToken])
  ).r;
  assert(ok.points_awarded === 1, 'compra com token novo deveria dar 1 ponto, veio ' + ok.points_awarded);
});

await scenario('alterar regra não recalcula o passado', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = (await one('select public.admin_update_rules(100, 0) as r')).r;
  assert(r.cents_per_point === 100, 'regra não atualizou');
  const old = (await one(`select points_awarded from public.purchases where idempotency_key = 'compra-001'`))
    .points_awarded;
  assert(old === 10, 'compra antiga não pode ser recalculada');
  const p = (
    await one(`select public.admin_register_purchase($1, 500, 'compra-regra-nova') as r`, [state.qrToken])
  ).r;
  assert(p.points_awarded === 5, 'nova regra: 500/100 = 5 pontos, veio ' + p.points_awarded);
  await one('select public.admin_update_rules(500, 0)');
});

await scenario('audit_log é append-only (UPDATE/DELETE/TRUNCATE bloqueados)', async () => {
  await actAs(null);
  await expectError(() => db.exec("update public.audit_log set action = 'INSERT'"), 'append-only');
  await expectError(() => db.exec('delete from public.audit_log'), 'append-only');
  await expectError(() => db.exec('truncate public.audit_log'), 'append-only');
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  await expectError(() => db.exec('delete from public.audit_log'), 'permission denied');
});

await scenario('auditoria registra operações e mascara ciphertext', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const rows = (
    await db.query(
      `select action, table_name, new_data, actor_id from public.audit_log where table_name = 'customers' order by id`,
    )
  ).rows;
  assert(rows.length >= 1, 'deveria haver auditoria de customers');
  const ins = rows.find((r) => r.action === 'INSERT');
  assert(
    ins.new_data.cpf_enc === '[ciphertext]',
    'audit_log vazou ciphertext: ' + JSON.stringify(ins.new_data.cpf_enc),
  );
  assert(ins.actor_id === null || ins.actor_id === ADMIN_ID, 'actor inesperado: ' + ins.actor_id);
  const p = (
    await db.query(
      `select count(*)::int as n from public.audit_log where table_name = 'purchases' and action = 'INSERT'`,
    )
  ).rows[0];
  assert(p.n >= 1, 'compras devem ser auditadas');
  const upd = (
    await db.query(
      `select count(*)::int as n from public.audit_log where table_name = 'redemptions' and action = 'UPDATE'`,
    )
  ).rows[0];
  assert(upd.n >= 1, 'cancelamento deve ser auditado');
});

await scenario('admin_issue_card é idempotente e cobre revogado', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const a = (await one('select public.admin_issue_card($1) as r', [state.customerId])).r;
  assert(
    a.created === false && a.qr_token === state.qrToken,
    'cartão ativo deveria ser devolvido sem alteração',
  );

  await actAs(null);
  await one(`update public.loyalty_cards set status = 'revoked', revoked_at = now() where customer_id = $1`, [
    state.customerId,
  ]);
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  await expectError(
    () => one(`select public.admin_register_purchase($1, 500, 'compra-revogado')`, [state.qrToken]),
    'cartão revogado',
  );
  const b = (await one('select public.admin_issue_card($1) as r', [state.customerId])).r;
  assert(
    b.created === true && b.status === 'active' && b.qr_token !== state.qrToken,
    'cartão revogado deveria ser renovado',
  );
});

await scenario('admin_update_customer re-cifra e valida', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const r = (
    await one(
      `select public.admin_update_customer($1, p_cep => '20040-020', p_phone => '21988887777') as r`,
      [state.customerId],
    )
  ).r;
  assert(
    Array.isArray(r.updated) && r.updated.includes('cep') && r.updated.includes('phone'),
    'campos atualizados incorretos',
  );
  const c = (await one('select public.admin_get_customer($1) as c', [state.customerId])).c;
  assert(c.cep === '20040-020', 'CEP não atualizou: ' + c.cep);
  assert(c.phone === '21988887777', 'phone não atualizou: ' + c.phone);
  await expectError(
    () => one(`select public.admin_update_customer($1, p_email => 'invalido')`, [state.customerId]),
    'e-mail inválido',
  );
});

await scenario('listagem admin de compras e catálogo de recompensas', async () => {
  await actAs('authenticated', { 'request.jwt.claim.sub': ADMIN_ID });
  const l = (await one('select public.admin_list_purchases($1, 2, null) as r', [state.customerId])).r;
  assert(l.purchases.length === 2, 'limit 2 não respeitado: ' + l.purchases.length);
  assert(l.total_count >= 4, 'total_count deveria contar todas: ' + l.total_count);
  await actAs('anon');
  const cat = (await one('select public.list_active_rewards() as r')).r;
  assert(
    cat.length === 1 && cat[0].name === 'Brigadeiro grátis',
    'catálogo público incorreto: ' + JSON.stringify(cat),
  );
});

// ───────────────────────── sumário ─────────────────────────
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} cenários passaram`);
if (failed.length > 0) {
  console.error('\nFalhas:');
  for (const f of failed) console.error(`  - ${f.name}: ${f.err}`);
  process.exit(1);
}
console.log('Banco validado: migrations aplicam limpo e todas as invariantes seguram.');
await db.close();
