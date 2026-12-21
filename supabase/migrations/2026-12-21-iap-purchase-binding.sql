-- Purchase binding and a set-expiry grant for Apple purchases.
--
-- NOT applied until the owner's operator applies it. improv-iap-verify
-- calls daybench.pro_apply_purchase; deploy this first, then the function.
--
-- Why: the function used to call pro_grant(p_user_id, p_plan, p_source,
-- p_until), which does not exist (pro_grant takes p_user and p_days and ADDS
-- days). Every purchase failed to grant, and a rename would still have
-- re-extended the entitlement on every re-verify. This function SETS the
-- expiry Apple sent and is idempotent: verifying the same transaction twice
-- leaves the same expiry.
--
-- It also binds each original transaction to the one account that claimed it,
-- so a second user restoring on the same phone cannot take the first user's
-- purchase.

create table if not exists daybench.iap_transactions (
  original_transaction_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id text not null,
  environment text not null check (environment in ('Production', 'Sandbox')),
  claimed_at timestamptz not null default now()
);

alter table daybench.iap_transactions enable row level security;
revoke all on daybench.iap_transactions from public, anon, authenticated;
grant all on daybench.iap_transactions to service_role;

create or replace function daybench.pro_apply_purchase(
  p_user uuid,
  p_plan text,
  p_source text,
  p_until timestamptz,
  p_original_tx text,
  p_product text,
  p_environment text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_until timestamptz;
begin
  if p_user is null or p_original_tx is null or length(p_original_tx) < 4 then
    raise exception 'a user and a transaction id are required' using errcode = '22023';
  end if;
  if p_until is null then
    raise exception 'an expiry is required' using errcode = '22023';
  end if;

  insert into daybench.iap_transactions as t (original_transaction_id, user_id, product_id, environment)
  values (p_original_tx, p_user, p_product, p_environment)
  on conflict (original_transaction_id) do nothing;

  select t.user_id into v_owner from daybench.iap_transactions t where t.original_transaction_id = p_original_tx;
  if v_owner is distinct from p_user then
    return jsonb_build_object('ok', false, 'reason', 'bound_elsewhere');
  end if;

  -- Set the expiry from the store; never shorten what is already there (a
  -- later hand grant stays), never add days.
  insert into daybench.pro_entitlements as e (user_id, plan, source, until, updated_at)
  values (p_user, coalesce(p_plan, 'pro'), coalesce(p_source, 'apple'), p_until, now())
  on conflict (user_id) do update set
    until = greatest(e.until, excluded.until),
    plan = case when excluded.until >= e.until then excluded.plan else e.plan end,
    source = case when excluded.until >= e.until then excluded.source else e.source end,
    updated_at = now()
  returning until into v_until;

  return jsonb_build_object('ok', true, 'until', v_until);
end;
$$;

revoke execute on function daybench.pro_apply_purchase(uuid, text, text, timestamptz, text, text, text)
  from public, anon, authenticated;
grant execute on function daybench.pro_apply_purchase(uuid, text, text, timestamptz, text, text, text)
  to service_role;
