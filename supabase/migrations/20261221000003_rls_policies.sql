-- Migration 003: RLS, is_admin(), grants e revokes
-- Feature: 001-fidelidade-core | Constituição: §IV (auditoria imutável), §II (PII)

-- ───────────────────── Helper is_admin() ────────────────────────
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
  select exists (
    select 1
      from public.administrators a
     where a.id = private.current_actor()
       and a.active
  );
$$;

create or replace function private.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = public, private, extensions, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'acesso negado' using errcode = '42501';
  end if;
end;
$$;

-- ───────────────────── RLS habilitado em tudo ───────────────────
alter table public.administrators enable row level security;
alter table public.customers enable row level security;
alter table public.loyalty_cards enable row level security;
alter table public.wallet_passes enable row level security;
alter table public.loyalty_rules enable row level security;
alter table public.purchases enable row level security;
alter table public.rewards enable row level security;
alter table public.redemptions enable row level security;
alter table public.audit_log enable row level security;

-- ───────────────────── Policies (default deny) ──────────────────
-- Administradores: cada um enxerga a própria linha
create policy administrators_select_self
  on public.administrators for select
  to authenticated
  using (id = private.current_actor());

-- Clientes: somente admin lê (PII fica decifrada apenas via RPC admin_get_customer)
create policy customers_select_admin
  on public.customers for select
  to authenticated
  using (public.is_admin());

create policy loyalty_cards_select_admin
  on public.loyalty_cards for select
  to authenticated
  using (public.is_admin());

create policy wallet_passes_select_admin
  on public.wallet_passes for select
  to authenticated
  using (public.is_admin());

create policy loyalty_rules_select_admin
  on public.loyalty_rules for select
  to authenticated
  using (public.is_admin());

create policy purchases_select_admin
  on public.purchases for select
  to authenticated
  using (public.is_admin());

create policy redemptions_select_admin
  on public.redemptions for select
  to authenticated
  using (public.is_admin());

create policy audit_log_select_admin
  on public.audit_log for select
  to authenticated
  using (public.is_admin());

-- Recompensas: catálogo ativo é público; admin vê todas
create policy rewards_select_public
  on public.rewards for select
  to anon, authenticated
  using (active = true);

create policy rewards_select_admin
  on public.rewards for select
  to authenticated
  using (public.is_admin());

-- ───────────────────── Privilégios ──────────────────────────────
-- Nada de DML direto: escrita só por RPC SECURITY DEFINER
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant select on public.rewards to anon;

-- audit_log é append-only também nos privilégios
revoke insert, update, delete, truncate, references, trigger on public.audit_log from anon, authenticated;
revoke update, delete, truncate on public.audit_log from service_role;

-- Schema private não é alcançável por clientes
revoke all on schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

-- is_admin() precisa ser executável para as policies funcionarem
grant execute on function public.is_admin() to anon, authenticated;
