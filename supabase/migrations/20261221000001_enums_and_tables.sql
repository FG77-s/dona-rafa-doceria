-- Migration 001: enums, tabelas e índices — Sistema de Fidelidade Dona Rafa
-- Feature: 001-fidelidade-core
-- Constituição: §II (PII cifrada), §III (banco é a fonte da verdade), §IV (auditoria imutável)

create extension if not exists pgcrypto;

create schema if not exists private;

-- ───────────────────────────── Enums ─────────────────────────────
create type public.admin_role as enum ('owner', 'staff');
create type public.card_status as enum ('active', 'revoked');
create type public.wallet_platform as enum ('google', 'apple');
create type public.wallet_pass_status as enum ('pending', 'issued', 'revoked');
create type public.redemption_status as enum ('pending', 'fulfilled', 'cancelled');

-- ────────────────────── Administradores ─────────────────────────
create table public.administrators (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role public.admin_role not null default 'staff',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Clientes ─────────────────────────────
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  cpf_hash text not null unique,
  cpf_enc bytea not null,
  email_hash text not null unique,
  email_enc bytea not null,
  phone_hash text not null,
  phone_enc bytea not null,
  cep text not null check (cep ~ '^[0-9]{5}-?[0-9]{3}$'),
  consent_at timestamptz not null,
  points_balance integer not null default 0 check (points_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customers_phone_hash_idx on public.customers (phone_hash);
create index customers_created_at_idx on public.customers (created_at desc);

-- ───────────────────── Cartões de fidelidade ────────────────────
create table public.loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references public.customers (id) on delete restrict,
  card_number text not null unique check (card_number ~ '^DR-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  qr_token uuid not null unique default gen_random_uuid(),
  status public.card_status not null default 'active',
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  updated_at timestamptz not null default now()
);

create index loyalty_cards_qr_token_idx on public.loyalty_cards (qr_token);

-- ─────────── Carteiras digitais (preparação para feature 002) ───
create table public.wallet_passes (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.loyalty_cards (id) on delete cascade,
  platform public.wallet_platform not null,
  external_id text,
  status public.wallet_pass_status not null default 'pending',
  issued_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (card_id, platform)
);

-- ─────────────────────── Regras de pontuação ────────────────────
create table public.loyalty_rules (
  id boolean primary key default true check (id),
  cents_per_point integer not null default 500 check (cents_per_point > 0),
  min_purchase_cents integer not null default 0 check (min_purchase_cents >= 0),
  updated_at timestamptz not null default now()
);

insert into public.loyalty_rules (id) values (true) on conflict (id) do nothing;

-- ─────────────────────────── Compras ────────────────────────────
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  card_id uuid references public.loyalty_cards (id) on delete set null,
  qr_token uuid,
  amount_cents integer not null check (amount_cents > 0),
  points_awarded integer not null check (points_awarded >= 0),
  idempotency_key text not null unique check (char_length(btrim(idempotency_key)) > 0),
  registered_by uuid references public.administrators (id) on delete set null,
  registered_at timestamptz not null default now()
);

create index purchases_customer_at_idx on public.purchases (customer_id, registered_at desc);
create index purchases_registered_at_idx on public.purchases (registered_at desc);

-- ─────────────────────── Recompensas e resgates ─────────────────
create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text,
  points_cost integer not null check (points_cost > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  reward_id uuid not null references public.rewards (id) on delete restrict,
  points_spent integer not null check (points_spent > 0),
  status public.redemption_status not null default 'pending',
  idempotency_key text not null unique check (char_length(btrim(idempotency_key)) > 0),
  redeemed_by uuid references public.administrators (id) on delete set null,
  redeemed_at timestamptz not null default now(),
  cancelled_at timestamptz
);

create index redemptions_customer_at_idx on public.redemptions (customer_id, redeemed_at desc);

-- ───────────────────── Auditoria (append-only) ──────────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text not null default 'system',
  table_name text not null,
  record_id text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  request_id text
);

create index audit_log_table_record_idx on public.audit_log (table_name, record_id);
create index audit_log_occurred_at_idx on public.audit_log (occurred_at desc);
