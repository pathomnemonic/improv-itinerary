-- Pro purchases bought in the App Store or Google Play (Dec 11, 2026).
--
-- Review before applying; a migration in the repo is NOT applied until Orion says so.
--
-- What this adds, in schema daybench only:
--   * pro_purchases: which store subscription (by its original transaction id for Apple, its
--     purchase token for Google) belongs to which account. One subscription belongs to one account
--     at a time. No client can read or write it.
--   * pro_record_purchase(...): the single writer, service role only. The verify-purchase edge
--     function calls it after the store itself has confirmed the purchase. It sets the account's row
--     in pro_entitlements (the table get_my_pro() already reads), so every Pro check in the app
--     and on the server keeps asking the one existing question.
--   * a trigger so that deleting an account's pro_entitlements row (delete_my_app_data does) also
--     deletes that account's purchase rows. Account deletion needs no other change.
--
-- A manual grant (source 'manual') is never shortened by a store purchase: the later date wins.

create table if not exists daybench.pro_purchases (
  original_id text primary key,
  store text not null check (store in ('apple', 'google')),
  user_id uuid not null,
  product_id text not null,
  until timestamptz not null,
  environment text not null default 'production',
  updated_at timestamptz not null default now()
);

create index if not exists pro_purchases_user_idx on daybench.pro_purchases (user_id, updated_at desc);

alter table daybench.pro_purchases enable row level security;
revoke all on daybench.pro_purchases from public, anon, authenticated;
grant all on daybench.pro_purchases to service_role;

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
  v_until timestamptz;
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

  -- A subscription that moved to another account no longer gives the old one Pro.
  if v_prev_user is not null and v_prev_user <> p_user then
    update daybench.pro_entitlements e
       set until = now(), updated_at = now()
     where e.user_id = v_prev_user and e.source = p_store;
  end if;

  select e.until into v_manual_until
    from daybench.pro_entitlements e
   where e.user_id = p_user and e.source = 'manual';

  v_until := p_until;
  if v_manual_until is not null and v_manual_until > v_until then
    v_until := v_manual_until;
  end if;

  insert into daybench.pro_entitlements as e (user_id, plan, source, until, updated_at)
  values (p_user, 'pro', case when v_manual_until is not null and v_manual_until > p_until then 'manual' else p_store end, v_until, now())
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

-- Deleting an account's entitlement row (delete_my_app_data does) deletes its purchase rows too.
create or replace function daybench.pro_purchases_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from daybench.pro_purchases where user_id = old.user_id;
  return old;
end;
$$;

revoke execute on function daybench.pro_purchases_cleanup() from public, anon, authenticated;

drop trigger if exists pro_entitlements_cleanup on daybench.pro_entitlements;
create trigger pro_entitlements_cleanup
  after delete on daybench.pro_entitlements
  for each row execute function daybench.pro_purchases_cleanup();
