-- Migration 005: RPC para atualização de carteiras via webhook
-- Feature: 001-fidelidade-core | Contratos: specs/001-fidelidade-core/contracts/rpc-functions.md

create or replace function public.admin_update_wallet_pass(
  p_card_id uuid,
  p_platform public.wallet_platform,
  p_status public.wallet_pass_status,
  p_external_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_row public.wallet_passes%rowtype;
  v_updated boolean := false;
begin
  perform private.require_admin();

  select * into v_row from public.wallet_passes
   where card_id = p_card_id and platform = p_platform;

  if not found then
    insert into public.wallet_passes (card_id, platform, status, external_id, issued_at)
    values (p_card_id, p_platform, p_status, p_external_id,
            case when p_status = 'issued' then now() else null end)
    returning * into v_row;
    v_updated := true;
  else
    update public.wallet_passes
       set status = coalesce(p_status, status),
           external_id = coalesce(p_external_id, external_id),
           issued_at = case
             when p_status = 'issued' and v_row.status <> 'issued' then now()
             when p_status <> 'issued' and p_status is not null then null
             else v_row.issued_at
           end,
           updated_at = now()
     where id = v_row.id
    returning * into v_row;
    v_updated := true;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'card_id', v_row.card_id,
    'platform', v_row.platform,
    'status', v_row.status,
    'external_id', v_row.external_id,
    'issued_at', v_row.issued_at,
    'updated_at', v_row.updated_at,
    'created', not v_updated
  );
end;
$$;

grant execute on function public.admin_update_wallet_pass(uuid, public.wallet_platform, public.wallet_pass_status, text) to authenticated;
