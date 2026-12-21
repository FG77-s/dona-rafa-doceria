-- Migration 002: helpers (cripto/validação), auditoria, pontos e updated_at
-- Feature: 001-fidelidade-core

-- ───────────────────── Helper: ator atual ───────────────────────
create or replace function private.current_actor()
returns uuid
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v text;
begin
  v := nullif(current_setting('request.jwt.claim.sub', true), '');
  if v is null then
    v := nullif(current_setting('app.actor_id', true), '');
  end if;
  if v is null then
    return null;
  end if;
  begin
    return v::uuid;
  exception when others then
    return null;
  end;
end;
$$;

-- ───────────────────── Helpers de criptografia ──────────────────
create or replace function private.encryption_key()
returns text
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  k text;
begin
  k := nullif(current_setting('app.settings.encryption_key', true), '');
  if k is null then
    raise exception 'chave de criptografia não configurada (app.settings.encryption_key)' using errcode = '55000';
  end if;
  return k;
end;
$$;

create or replace function private.hash_value(p_value text)
returns text
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  return encode(hmac(p_value, private.encryption_key(), 'sha256'), 'hex');
end;
$$;

create or replace function private.encrypt_value(p_value text)
returns bytea
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  return pgp_sym_encrypt(p_value, private.encryption_key(), 'cipher-algo=aes256');
end;
$$;

create or replace function private.decrypt_value(p_value bytea)
returns text
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  if p_value is null then
    return null;
  end if;
  return pgp_sym_decrypt(p_value, private.encryption_key());
end;
$$;

-- ───────────────────── Helpers de validação ─────────────────────
create or replace function private.digits_only(p_value text)
returns text
language sql
immutable
set search_path = public, private, extensions, pg_temp
as $$
  select regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g');
$$;

create or replace function private.is_valid_cpf(p_cpf text)
returns boolean
language plpgsql
immutable
set search_path = public, private, extensions, pg_temp
as $$
declare
  v text := regexp_replace(coalesce(p_cpf, ''), '[^0-9]', '', 'g');
  i int;
  sum int;
  d int;
begin
  if char_length(v) <> 11 then
    return false;
  end if;
  if v ~ '^([0-9])\1{10}$' then
    return false;
  end if;

  sum := 0;
  for i in 1..9 loop
    sum := sum + substr(v, i, 1)::int * (11 - i);
  end loop;
  d := (sum * 10) % 11;
  if d = 10 then d := 0; end if;
  if d <> substr(v, 10, 1)::int then
    return false;
  end if;

  sum := 0;
  for i in 1..10 loop
    sum := sum + substr(v, i, 1)::int * (12 - i);
  end loop;
  d := (sum * 10) % 11;
  if d = 10 then d := 0; end if;
  return d = substr(v, 11, 1)::int;
end;
$$;

create or replace function private.is_valid_email(p_email text)
returns boolean
language sql
immutable
set search_path = public, private, extensions, pg_temp
as $$
  select coalesce(p_email, '') ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$';
$$;

-- ───────────────────── Pontuação ────────────────────────────────
create or replace function private.calculate_points(p_amount_cents integer)
returns integer
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_cents_per_point int;
  v_min int;
begin
  select cents_per_point, min_purchase_cents
    into v_cents_per_point, v_min
    from public.loyalty_rules
   where id;
  if p_amount_cents is null or p_amount_cents < v_min then
    return 0;
  end if;
  return p_amount_cents / v_cents_per_point;
end;
$$;

-- ───────────────────── Número de cartão ─────────────────────────
create or replace function private.generate_card_number()
returns text
language plpgsql
volatile
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
  i int;
  attempt int := 0;
begin
  loop
    attempt := attempt + 1;
    code := 'DR-';
    for i in 1..8 loop
      if i = 5 then
        code := code || '-';
      end if;
      code := code || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
    end loop;
    if not exists (select 1 from public.loyalty_cards where card_number = code) then
      return code;
    end if;
    if attempt >= 20 then
      raise exception 'falha ao gerar número de cartão' using errcode = '55000';
    end if;
  end loop;
end;
$$;

-- ───────────────────── updated_at ───────────────────────────────
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, private, extensions, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ───────────────────── Auditoria ────────────────────────────────
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_actor uuid;
  v_role text;
  v_req text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new);
  end if;

  -- nunca grava ciphertext de PII no audit_log
  if v_old is not null then
    select jsonb_object_agg(e.k, case when e.k like '%\_enc' then to_jsonb('[ciphertext]'::text) else e.v end)
      into v_old from jsonb_each(v_old) as e(k, v);
  end if;
  if v_new is not null then
    select jsonb_object_agg(e.k, case when e.k like '%\_enc' then to_jsonb('[ciphertext]'::text) else e.v end)
      into v_new from jsonb_each(v_new) as e(k, v);
  end if;

  v_actor := private.current_actor();
  v_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
  v_req := nullif(current_setting('app.request_id', true), '');

  insert into public.audit_log (actor_id, actor_role, table_name, record_id, action, old_data, new_data, request_id)
  values (
    v_actor,
    v_role,
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id', 'singleton'),
    tg_op,
    v_old,
    v_new,
    v_req
  );
  return null;
end;
$$;

create or replace function private.deny_audit_mutation()
returns trigger
language plpgsql
set search_path = public, private, extensions, pg_temp
as $$
begin
  raise exception 'audit_log é append-only: % bloqueado', tg_op using errcode = '42501';
end;
$$;

-- ───────────────────── Triggers de compra ───────────────────────
create or replace function private.apply_purchase_before()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  if new.amount_cents is null or new.amount_cents <= 0 then
    raise exception 'valor da compra deve ser maior que zero' using errcode = '22023';
  end if;
  new.points_awarded := private.calculate_points(new.amount_cents);
  new.registered_by := coalesce(new.registered_by, private.current_actor());
  return new;
end;
$$;

create or replace function private.apply_purchase_after()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  update public.customers
     set points_balance = points_balance + new.points_awarded
   where id = new.customer_id;
  return null;
end;
$$;

-- ───────────────────── Triggers de resgate ──────────────────────
create or replace function private.apply_redemption_before()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_reward record;
begin
  select id, points_cost, active into v_reward from public.rewards where id = new.reward_id;
  if not found then
    raise exception 'recompensa não encontrada' using errcode = '22023';
  end if;
  if not v_reward.active then
    raise exception 'recompensa inativa' using errcode = '22023';
  end if;
  new.points_spent := v_reward.points_cost;
  new.status := coalesce(new.status, 'pending');
  new.redeemed_by := coalesce(new.redeemed_by, private.current_actor());
  return new;
end;
$$;

create or replace function private.apply_redemption_after()
returns trigger
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.customers
       set points_balance = points_balance - new.points_spent
     where id = new.customer_id
       and points_balance >= new.points_spent;
    if not found then
      raise exception 'saldo insuficiente' using errcode = 'P0001';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status = 'cancelled' and old.status <> 'cancelled' then
      update public.customers
         set points_balance = points_balance + new.points_spent
       where id = new.customer_id;
    end if;
  end if;
  return null;
end;
$$;

create or replace function private.guard_redemption_update()
returns trigger
language plpgsql
set search_path = public, private, extensions, pg_temp
as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'resgate cancelado não pode ser reativado' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ───────────────────── Instalação dos triggers ───────────────────
create trigger customers_touch_updated_at
  before update on public.customers
  for each row execute function private.touch_updated_at();

create trigger loyalty_cards_touch_updated_at
  before update on public.loyalty_cards
  for each row execute function private.touch_updated_at();

create trigger wallet_passes_touch_updated_at
  before update on public.wallet_passes
  for each row execute function private.touch_updated_at();

create trigger rewards_touch_updated_at
  before update on public.rewards
  for each row execute function private.touch_updated_at();

create trigger loyalty_rules_touch_updated_at
  before update on public.loyalty_rules
  for each row execute function private.touch_updated_at();

create trigger purchases_apply_before
  before insert on public.purchases
  for each row execute function private.apply_purchase_before();

create trigger purchases_apply_after
  after insert on public.purchases
  for each row execute function private.apply_purchase_after();

create trigger redemptions_apply_before
  before insert on public.redemptions
  for each row execute function private.apply_redemption_before();

create trigger redemptions_guard_update
  before update on public.redemptions
  for each row execute function private.guard_redemption_update();

create trigger redemptions_apply_after
  after insert or update on public.redemptions
  for each row execute function private.apply_redemption_after();

-- Auditoria (append-only)
create trigger audit_log_deny_update_delete
  before update or delete on public.audit_log
  for each row execute function private.deny_audit_mutation();

create trigger audit_log_deny_truncate
  before truncate on public.audit_log
  for each statement execute function private.deny_audit_mutation();

create trigger customers_audit
  after insert or update or delete on public.customers
  for each row execute function private.audit_row();

create trigger loyalty_cards_audit
  after insert or update or delete on public.loyalty_cards
  for each row execute function private.audit_row();

create trigger wallet_passes_audit
  after insert or update or delete on public.wallet_passes
  for each row execute function private.audit_row();

create trigger purchases_audit
  after insert or update or delete on public.purchases
  for each row execute function private.audit_row();

create trigger redemptions_audit
  after insert or update or delete on public.redemptions
  for each row execute function private.audit_row();

create trigger rewards_audit
  after insert or update or delete on public.rewards
  for each row execute function private.audit_row();

create trigger administrators_audit
  after insert or update or delete on public.administrators
  for each row execute function private.audit_row();

create trigger loyalty_rules_audit
  after insert or update or delete on public.loyalty_rules
  for each row execute function private.audit_row();
