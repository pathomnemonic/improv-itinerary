-- Fix for pro_record_purchase (Dec 13, 2026). Safe to apply whether or not 2026-12-11-pro-purchases.sql
-- is already applied: it only replaces the function.
--
-- The bug: the account's entitlement was set to the date of the purchase just recorded. An account with
-- a current yearly subscription and an older, lapsed monthly one could have the lapsed one re-checked
-- (a restore, a store notification), and the entitlement would drop back to the lapsed date, taking Pro
-- away from someone who is paid up. The fix: the entitlement is the latest end across ALL of the
-- account's purchase rows and any manual grant, so no single check can shorten it.

create or replace function daybench.pro_record_purchase(
  p_user uuid,
  p_store text,
  p_original_id text,
  p_product text,
  p_until timestamptz,
  p_environment text default 'production'
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev_user uuid;
  v_manual_until timestamptz;
  v_store_until timestamptz;
  v_until timestamptz;
  v_source text;
begin
  if p_user is null or p_original_id is null or p_until is null then
    raise exception 'user, original id and until are required' using errcode = '22023';
  end if;
  if p_store not in ('apple', 'google') then
    raise exception 'unknown store' using errcode = '22023';
  end if;

  select user_id into v_prev_user from daybench.pro_purchases where original_id = p_original_id;

  insert into daybench.pro_purchases as pp (original_id, store, user_id, product_id, until, environment, updated_at)
  values (p_original_id, p_store, p_user, p_product, p_until, coalesce(p_environment, 'production'), now())
  on conflict (original_id) do update set
    user_id = excluded.user_id,
    product_id = excluded.product_id,
    until = excluded.until,
    environment = excluded.environment,
    updated_at = now();

  -- A subscription that moved to another account no longer counts for the old one: recompute theirs.
  if v_prev_user is not null and v_prev_user <> p_user then
    select max(pp.until) into v_store_until from daybench.pro_purchases pp where pp.user_id = v_prev_user;
    update daybench.pro_entitlements e
       set until = coalesce(v_store_until, now()), updated_at = now()
     where e.user_id = v_prev_user and e.source in ('apple', 'google');
  end if;

  select max(pp.until) into v_store_until from daybench.pro_purchases pp where pp.user_id = p_user;
  select e.until into v_manual_until
    from daybench.pro_entitlements e
   where e.user_id = p_user and e.source = 'manual';

  if v_manual_until is not null and v_manual_until > v_store_until then
    v_until := v_manual_until;
    v_source := 'manual';
  else
    v_until := v_store_until;
    v_source := p_store;
  end if;

  insert into daybench.pro_entitlements as e (user_id, plan, source, until, updated_at)
  values (p_user, 'pro', v_source, v_until, now())
  on conflict (user_id) do update set
    plan = 'pro',
    source = excluded.source,
    until = excluded.until,
    updated_at = now();

  return v_until;
end;
$$;

revoke execute on function daybench.pro_record_purchase(uuid, text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function daybench.pro_record_purchase(uuid, text, text, text, timestamptz, text) to service_role;
