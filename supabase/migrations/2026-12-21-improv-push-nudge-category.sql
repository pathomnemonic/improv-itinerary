-- Add 'collaborator.nudge' to the enqueue_push_event category allowlist.
-- This is the ONLY change to enqueue_push_event: the rest of the body
-- is identical to the carried original at head 6c4fa536.

create or replace function daybench.enqueue_push_event(
  p_trip_id uuid,
  p_category text,
  p_title text,
  p_body text,
  p_data jsonb,
  p_dedupe_key text,
  p_ttl_seconds integer,
  p_collapse_key text,
  p_audience text,
  p_recipient_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_inserted integer := 0;
  v_rows integer := 0;
  v_recipient uuid;
begin
  if v_me is null then
    raise exception 'a signed in user is required to produce a push event'
      using errcode = '42501';
  end if;
  if p_category not in (
    'disruption.owner_alert',
    'collaborator.proposal',
    'trip.reflowed',
    'safety.checkin_missed',
    'safety.help_requested',
    'collaborator.nudge'          -- ADDED by this migration
  ) then
    raise exception 'unknown improv push category' using errcode = '22023';
  end if;
  if p_audience not in ('self', 'owner', 'members_except_self', 'named') then
    raise exception 'unknown push audience' using errcode = '22023';
  end if;
  if p_title is null or p_body is null or p_dedupe_key is null then
    raise exception 'title, body, and dedupe key are required'
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from daybench.trip_members m
    where m.trip_id = p_trip_id and m.user_id = v_me
  ) then
    raise exception 'the caller is not a member of this trip'
      using errcode = '42501';
  end if;
  if p_audience = 'named' then
    if p_recipient_user_id is null or not exists (
      select 1 from daybench.trip_members m
      where m.trip_id = p_trip_id and m.user_id = p_recipient_user_id
    ) then
      raise exception 'the named recipient is not a member of this trip'
        using errcode = '42501';
    end if;
  end if;

  for v_recipient in
    select r.user_id
    from (
      select m.user_id
      from daybench.trip_members m
      where m.trip_id = p_trip_id
        and (
          (p_audience = 'self' and m.user_id = v_me)
          or (p_audience = 'owner' and m.role = 'owner')
          or (p_audience = 'members_except_self' and m.user_id <> v_me)
          or (p_audience = 'named' and m.user_id = p_recipient_user_id)
        )
    ) r
  loop
    -- Preference suppression at enqueue (the dispatcher enforces the
    -- same table again at delivery time).
    if exists (
      select 1 from public.notification_preferences p
      where p.user_id = v_recipient
        and p.app_id = 'improv'
        and p.category = p_category
        and p.enabled = false
    ) then
      continue;
    end if;
    insert into public.notification_outbox (
      app_id, recipient_user_id, category, title, body, data,
      collapse_key, ttl_seconds, dedupe_key
    )
    values (
      'improv',
      v_recipient,
      p_category,
      p_title,
      p_body,
      coalesce(p_data, '{}'::jsonb),
      p_collapse_key,
      least(greatest(coalesce(p_ttl_seconds, 3600), 60), 604800),
      case
        when p_audience = 'members_except_self'
          then p_dedupe_key || ':' || v_recipient::text
        else p_dedupe_key
      end
    )
    on conflict (dedupe_key) do nothing;
    get diagnostics v_rows = row_count;
    v_inserted := v_inserted + v_rows;
  end loop;
  return v_inserted;
end;
$$;

revoke execute on function daybench.enqueue_push_event(
  uuid, text, text, text, jsonb, text, integer, text, text, uuid
) from public, anon;
grant execute on function daybench.enqueue_push_event(
  uuid, text, text, text, jsonb, text, integer, text, text, uuid
) to authenticated;
