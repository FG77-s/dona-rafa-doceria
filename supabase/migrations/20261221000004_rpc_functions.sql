-- Migration 004: RPCs públicas e administrativas
-- Feature: 001-fidelidade-core | Contratos: specs/001-fidelidade-core/contracts/rpc-functions.md

-- ═══════════════════════════ PÚBLICAS ═══════════════════════════

-- Cadastro de cliente + emissão de cartão (transação única)
create or replace function public.register_customer(
  p_full_name text,
  p_cpf text,
  p_email text,
  p_phone text,
  p_cep text,
  p_consent boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
  v_cpf text := private.digits_only(coalesce(p_cpf, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_phone text := private.digits_only(coalesce(p_phone, ''));
  v_cep text := btrim(coalesce(p_cep, ''));
  v_customer_id uuid;
  v_card public.loyalty_cards%rowtype;
  v_balance int;
begin
  if coalesce(p_consent, false) is not true then
    raise exception 'consentimento LGPD obrigatório' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'nome inválido' using errcode = '22023';
  end if;
  if not private.is_valid_cpf(v_cpf) then
    raise exception 'CPF inválido' using errcode = '22023';
  end if;
  if not private.is_valid_email(v_email) or char_length(v_email) > 254 then
    raise exception 'e-mail inválido' using errcode = '22023';
  end if;
  if char_length(v_phone) < 10 or char_length(v_phone) > 11 then
    raise exception 'celular inválido' using errcode = '22023';
  end if;
  if v_cep !~ '^[0-9]{5}-?[0-9]{3}$' then
    raise exception 'CEP inválido' using errcode = '22023';
  end if;

  if exists (select 1 from public.customers where cpf_hash = private.hash_value(v_cpf)) then
    raise exception 'cliente já cadastrado para este CPF' using errcode = '23505';
  end if;
  if exists (select 1 from public.customers where email_hash = private.hash_value(v_email)) then
    raise exception 'cliente já cadastrado para este e-mail' using errcode = '23505';
  end if;

  insert into public.customers (full_name, cpf_hash, cpf_enc, email_hash, email_enc, phone_hash, phone_enc, cep, consent_at)
  values (
    v_name,
    private.hash_value(v_cpf),
    private.encrypt_value(v_cpf),
    private.hash_value(v_email),
    private.encrypt_value(v_email),
    private.hash_value(v_phone),
    private.encrypt_value(v_phone),
    regexp_replace(v_cep, '^([0-9]{5})([0-9]{3})$', '\1-\2'),
    now()
  )
  returning id into v_customer_id;

  insert into public.loyalty_cards (customer_id, card_number, qr_token)
  values (v_customer_id, private.generate_card_number(), gen_random_uuid())
  returning * into v_card;

  select points_balance into v_balance from public.customers where id = v_customer_id;

  return jsonb_build_object(
    'customer_id', v_customer_id,
    'card_id', v_card.id,
    'card_number', v_card.card_number,
    'qr_token', v_card.qr_token,
    'points_balance', v_balance
  );
end;
$$;

-- Catálogo público de recompensas ativas
create or replace function public.list_active_rewards()
returns jsonb
language sql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', id, 'name', name, 'description', description, 'points_cost', points_cost) order by points_cost asc, name asc),
    '[]'::jsonb
  )
  from public.rewards
  where active;
$$;

-- ═══════════════════════ ADMINISTRATIVAS ═══════════════════════

create or replace function public.admin_get_customer(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_c record;
  v_card jsonb;
begin
  perform private.require_admin();

  select * into v_c from public.customers where id = p_customer_id;
  if not found then
    raise exception 'cliente não encontrado' using errcode = 'P0002';
  end if;

  select jsonb_build_object('id', id, 'card_number', card_number, 'qr_token', qr_token, 'status', status, 'issued_at', issued_at)
    into v_card
    from public.loyalty_cards where customer_id = p_customer_id;

  return jsonb_build_object(
    'id', v_c.id,
    'full_name', v_c.full_name,
    'cpf', regexp_replace(private.decrypt_value(v_c.cpf_enc), '^([0-9]{3})([0-9]{3})([0-9]{3})([0-9]{2})$', '\1.\2.\3-\4'),
    'email', private.decrypt_value(v_c.email_enc),
    'phone', private.decrypt_value(v_c.phone_enc),
    'cep', v_c.cep,
    'points_balance', v_c.points_balance,
    'consent_at', v_c.consent_at,
    'created_at', v_c.created_at,
    'updated_at', v_c.updated_at,
    'card', v_card
  );
end;
$$;

create or replace function public.admin_update_customer(
  p_customer_id uuid,
  p_full_name text default null,
  p_email text default null,
  p_phone text default null,
  p_cep text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_c record;
  v_name text := btrim(coalesce(p_full_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_phone text := private.digits_only(coalesce(p_phone, ''));
  v_cep text := btrim(coalesce(p_cep, ''));
  v_updated text[] := '{}';
begin
  perform private.require_admin();

  select * into v_c from public.customers where id = p_customer_id;
  if not found then
    raise exception 'cliente não encontrado' using errcode = 'P0002';
  end if;

  if p_full_name is not null then
    if char_length(v_name) < 2 or char_length(v_name) > 120 then
      raise exception 'nome inválido' using errcode = '22023';
    end if;
    v_updated := array_append(v_updated, 'full_name');
  end if;

  if p_email is not null then
    if not private.is_valid_email(v_email) or char_length(v_email) > 254 then
      raise exception 'e-mail inválido' using errcode = '22023';
    end if;
    if exists (select 1 from public.customers where email_hash = private.hash_value(v_email) and id <> p_customer_id) then
      raise exception 'cliente já cadastrado para este e-mail' using errcode = '23505';
    end if;
    v_updated := array_append(v_updated, 'email');
  end if;

  if p_phone is not null then
    if char_length(v_phone) < 10 or char_length(v_phone) > 11 then
      raise exception 'celular inválido' using errcode = '22023';
    end if;
    v_updated := array_append(v_updated, 'phone');
  end if;

  if p_cep is not null then
    if v_cep !~ '^[0-9]{5}-?[0-9]{3}$' then
      raise exception 'CEP inválido' using errcode = '22023';
    end if;
    v_updated := array_append(v_updated, 'cep');
  end if;

  if array_length(v_updated, 1) is null then
    return jsonb_build_object('customer_id', p_customer_id, 'updated', '[]'::jsonb);
  end if;

  update public.customers
     set full_name = case when p_full_name is not null then v_name else full_name end,
         email_hash = case when p_email is not null then private.hash_value(v_email) else email_hash end,
         email_enc = case when p_email is not null then private.encrypt_value(v_email) else email_enc end,
         phone_hash = case when p_phone is not null then private.hash_value(v_phone) else phone_hash end,
         phone_enc = case when p_phone is not null then private.encrypt_value(v_phone) else phone_enc end,
         cep = case when p_cep is not null then regexp_replace(v_cep, '^([0-9]{5})([0-9]{3})$', '\1-\2') else cep end
   where id = p_customer_id;

  return jsonb_build_object('customer_id', p_customer_id, 'updated', to_jsonb(v_updated));
end;
$$;

create or replace function public.admin_issue_card(p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_card public.loyalty_cards%rowtype;
  v_created boolean := false;
begin
  perform private.require_admin();

  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'cliente não encontrado' using errcode = 'P0002';
  end if;

  select * into v_card from public.loyalty_cards where customer_id = p_customer_id;

  if found and v_card.status = 'active' then
    return jsonb_build_object(
      'card_id', v_card.id, 'card_number', v_card.card_number,
      'qr_token', v_card.qr_token, 'status', v_card.status, 'created', false
    );
  end if;

  if found then
    update public.loyalty_cards
       set status = 'active',
           revoked_at = null,
           qr_token = gen_random_uuid(),
           card_number = private.generate_card_number()
     where id = v_card.id
    returning * into v_card;
    v_created := true;
  else
    insert into public.loyalty_cards (customer_id, card_number, qr_token)
    values (p_customer_id, private.generate_card_number(), gen_random_uuid())
    returning * into v_card;
    v_created := true;
  end if;

  return jsonb_build_object(
    'card_id', v_card.id, 'card_number', v_card.card_number,
    'qr_token', v_card.qr_token, 'status', v_card.status, 'created', v_created
  );
end;
$$;

create or replace function public.admin_rotate_qr_token(p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_card public.loyalty_cards%rowtype;
begin
  perform private.require_admin();

  update public.loyalty_cards
     set qr_token = gen_random_uuid()
   where customer_id = p_customer_id
  returning * into v_card;

  if not found then
    raise exception 'cartão não encontrado' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'card_id', v_card.id,
    'qr_token', v_card.qr_token,
    'previous_token_invalidated', true
  );
end;
$$;

create or replace function public.admin_register_purchase(
  p_qr_token uuid,
  p_amount_cents integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_card public.loyalty_cards%rowtype;
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  v_id uuid;
  v_points int;
  v_balance int;
  v_existing record;
begin
  perform private.require_admin();

  if v_key = '' then
    raise exception 'idempotency_key obrigatório' using errcode = '22023';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'valor da compra deve ser maior que zero' using errcode = '22023';
  end if;

  select * into v_card from public.loyalty_cards where qr_token = p_qr_token;
  if not found then
    raise exception 'QR Code inválido' using errcode = '22023';
  end if;
  if v_card.status <> 'active' then
    raise exception 'cartão revogado' using errcode = '22023';
  end if;

  insert into public.purchases (customer_id, card_id, qr_token, amount_cents, idempotency_key, registered_by)
  values (v_card.customer_id, v_card.id, v_card.qr_token, p_amount_cents, v_key, private.current_actor())
  on conflict (idempotency_key) do nothing
  returning id, points_awarded into v_id, v_points;

  if v_id is null then
    select p.id, p.customer_id, p.amount_cents, p.points_awarded, c.points_balance
      into v_existing
      from public.purchases p
      join public.customers c on c.id = p.customer_id
     where p.idempotency_key = v_key;
    return jsonb_build_object(
      'purchase_id', v_existing.id,
      'customer_id', v_existing.customer_id,
      'amount_cents', v_existing.amount_cents,
      'points_awarded', v_existing.points_awarded,
      'points_balance', v_existing.points_balance,
      'already_registered', true
    );
  end if;

  select points_balance into v_balance from public.customers where id = v_card.customer_id;

  return jsonb_build_object(
    'purchase_id', v_id,
    'customer_id', v_card.customer_id,
    'amount_cents', p_amount_cents,
    'points_awarded', v_points,
    'points_balance', v_balance,
    'already_registered', false
  );
end;
$$;

create or replace function public.admin_list_purchases(
  p_customer_id uuid default null,
  p_limit integer default 50,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_result jsonb;
begin
  perform private.require_admin();

  with filtered as (
    select p.*, count(*) over () as total_count
      from public.purchases p
     where (p_customer_id is null or p.customer_id = p_customer_id)
       and (p_before is null or p.registered_at < p_before)
     order by p.registered_at desc, p.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
  )
  select jsonb_build_object(
    'purchases', coalesce(
      (select jsonb_agg(to_jsonb(filtered) - 'total_count' order by filtered.registered_at desc, filtered.id desc) from filtered),
      '[]'::jsonb
    ),
    'total_count', coalesce((select max(total_count) from filtered), 0)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_list_customer_history(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_result jsonb;
  v_balance int;
begin
  perform private.require_admin();

  select points_balance into v_balance from public.customers where id = p_customer_id;
  if not found then
    raise exception 'cliente não encontrado' using errcode = 'P0002';
  end if;

  with entries as (
    select 'purchase'::text as kind, p.registered_at as at, p.points_awarded as points,
           p.amount_cents as amount_cents, null::text as status, p.id as ref_id
      from public.purchases p
     where p.customer_id = p_customer_id
    union all
    select 'redemption'::text, r.redeemed_at, -r.points_spent,
           null::integer, r.status::text, r.id
      from public.redemptions r
     where r.customer_id = p_customer_id
  )
  select jsonb_build_object(
    'customer_id', p_customer_id,
    'points_balance', v_balance,
    'entries', coalesce(
      (select jsonb_agg(to_jsonb(entries) order by entries.at asc, entries.ref_id asc) from entries),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_create_reward(
  p_name text,
  p_description text,
  p_points_cost integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_reward public.rewards%rowtype;
begin
  perform private.require_admin();

  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'nome da recompensa inválido' using errcode = '22023';
  end if;
  if p_points_cost is null or p_points_cost <= 0 then
    raise exception 'custo em pontos deve ser maior que zero' using errcode = '22023';
  end if;

  insert into public.rewards (name, description, points_cost)
  values (v_name, p_description, p_points_cost)
  returning * into v_reward;

  return jsonb_build_object(
    'id', v_reward.id, 'name', v_reward.name, 'description', v_reward.description,
    'points_cost', v_reward.points_cost, 'active', v_reward.active
  );
end;
$$;

create or replace function public.admin_set_reward_active(p_reward_id uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_reward public.rewards%rowtype;
begin
  perform private.require_admin();

  update public.rewards set active = coalesce(p_active, false) where id = p_reward_id
  returning * into v_reward;
  if not found then
    raise exception 'recompensa não encontrada' using errcode = 'P0002';
  end if;

  return jsonb_build_object('id', v_reward.id, 'name', v_reward.name, 'active', v_reward.active);
end;
$$;

create or replace function public.admin_redeem_reward(
  p_qr_token uuid,
  p_reward_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_card public.loyalty_cards%rowtype;
  v_reward public.rewards%rowtype;
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  v_id uuid;
  v_spent int;
  v_status public.redemption_status;
  v_balance int;
  v_existing record;
begin
  perform private.require_admin();

  if v_key = '' then
    raise exception 'idempotency_key obrigatório' using errcode = '22023';
  end if;

  select * into v_card from public.loyalty_cards where qr_token = p_qr_token;
  if not found then
    raise exception 'QR Code inválido' using errcode = '22023';
  end if;
  if v_card.status <> 'active' then
    raise exception 'cartão revogado' using errcode = '22023';
  end if;

  select * into v_reward from public.rewards where id = p_reward_id;
  if not found then
    raise exception 'recompensa não encontrada' using errcode = '22023';
  end if;
  if not v_reward.active then
    raise exception 'recompensa inativa' using errcode = '22023';
  end if;

  insert into public.redemptions (customer_id, reward_id, points_spent, idempotency_key, redeemed_by)
  values (v_card.customer_id, p_reward_id, v_reward.points_cost, v_key, private.current_actor())
  on conflict (idempotency_key) do nothing
  returning id, points_spent, status into v_id, v_spent, v_status;

  if v_id is null then
    select r.id, r.customer_id, r.points_spent, r.status, c.points_balance
      into v_existing
      from public.redemptions r
      join public.customers c on c.id = r.customer_id
     where r.idempotency_key = v_key;
    return jsonb_build_object(
      'redemption_id', v_existing.id,
      'customer_id', v_existing.customer_id,
      'points_spent', v_existing.points_spent,
      'points_balance', v_existing.points_balance,
      'status', v_existing.status,
      'already_registered', true
    );
  end if;

  select points_balance into v_balance from public.customers where id = v_card.customer_id;

  return jsonb_build_object(
    'redemption_id', v_id,
    'customer_id', v_card.customer_id,
    'points_spent', v_spent,
    'points_balance', v_balance,
    'status', v_status,
    'already_registered', false
  );
end;
$$;

create or replace function public.admin_cancel_redemption(p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_row record;
  v_balance int;
begin
  perform private.require_admin();

  update public.redemptions
     set status = 'cancelled',
         cancelled_at = coalesce(cancelled_at, now())
   where id = p_redemption_id
     and status in ('pending', 'fulfilled')
  returning id, customer_id, points_spent, status into v_row;

  if not found then
    select r.id, r.customer_id, c.points_balance into v_row
      from public.redemptions r
      join public.customers c on c.id = r.customer_id
     where r.id = p_redemption_id;
    if not found then
      raise exception 'resgate não encontrado' using errcode = 'P0002';
    end if;
    return jsonb_build_object(
      'redemption_id', p_redemption_id,
      'status', 'cancelled',
      'points_refunded', 0,
      'points_balance', v_row.points_balance,
      'already_cancelled', true
    );
  end if;

  select points_balance into v_balance from public.customers where id = v_row.customer_id;

  return jsonb_build_object(
    'redemption_id', p_redemption_id,
    'status', 'cancelled',
    'points_refunded', v_row.points_spent,
    'points_balance', v_balance,
    'already_cancelled', false
  );
end;
$$;

create or replace function public.admin_update_rules(
  p_cents_per_point integer,
  p_min_purchase_cents integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_rules public.loyalty_rules%rowtype;
begin
  perform private.require_admin();

  if p_cents_per_point is null or p_cents_per_point <= 0 then
    raise exception 'cents_per_point deve ser maior que zero' using errcode = '22023';
  end if;
  if p_min_purchase_cents is null or p_min_purchase_cents < 0 then
    raise exception 'min_purchase_cents inválido' using errcode = '22023';
  end if;

  update public.loyalty_rules
     set cents_per_point = p_cents_per_point,
         min_purchase_cents = p_min_purchase_cents
   where id
  returning * into v_rules;

  return jsonb_build_object(
    'cents_per_point', v_rules.cents_per_point,
    'min_purchase_cents', v_rules.min_purchase_cents,
    'updated_at', v_rules.updated_at
  );
end;
$$;

-- ════════════════════════ PRIVILÉGIOS ══════════════════════════

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.register_customer(text, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.list_active_rewards() to anon, authenticated;

grant execute on function public.admin_get_customer(uuid) to authenticated;
grant execute on function public.admin_update_customer(uuid, text, text, text, text) to authenticated;
grant execute on function public.admin_issue_card(uuid) to authenticated;
grant execute on function public.admin_rotate_qr_token(uuid) to authenticated;
grant execute on function public.admin_register_purchase(uuid, integer, text) to authenticated;
grant execute on function public.admin_list_purchases(uuid, integer, timestamptz) to authenticated;
grant execute on function public.admin_list_customer_history(uuid) to authenticated;
grant execute on function public.admin_create_reward(text, text, integer) to authenticated;
grant execute on function public.admin_set_reward_active(uuid, boolean) to authenticated;
grant execute on function public.admin_redeem_reward(uuid, uuid, text) to authenticated;
grant execute on function public.admin_cancel_redemption(uuid) to authenticated;
grant execute on function public.admin_update_rules(integer, integer) to authenticated;
