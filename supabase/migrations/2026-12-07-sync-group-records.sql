-- Group trip records ride the envelope sync: companions, votes and cost splits.
-- Same shape, guard trigger and trip scoped policies as daybench.items. Apply once; safe to re-run.
do $$
declare t text;
begin
  foreach t in array array['companions', 'votes', 'cost_splits'] loop
    execute format($f$
      create table if not exists daybench.%1$I (
        id uuid primary key,
        trip_id uuid not null references daybench.trips (id) on delete cascade,
        payload jsonb not null,
        updated_at timestamptz not null,
        updated_by uuid not null,
        deleted boolean not null default false,
        synced_at timestamptz not null default now(),
        constraint %1$s_payload_object check (jsonb_typeof(payload) = 'object')
      )$f$, t);
    execute format('create index if not exists %1$s_cursor_idx on daybench.%1$I (synced_at, id)', t);
    execute format('create index if not exists %1$s_trip_idx on daybench.%1$I (trip_id)', t);
    execute format('drop trigger if exists %1$s_envelope on daybench.%1$I', t);
    execute format('create trigger %1$s_envelope before insert or update on daybench.%1$I for each row execute function daybench.envelope_guard()', t);
    execute format('alter table daybench.%1$I enable row level security', t);
    execute format('drop policy if exists %1$s_select on daybench.%1$I', t);
    execute format('create policy %1$s_select on daybench.%1$I for select to authenticated using (daybench.can_read_trip(trip_id))', t);
    execute format('drop policy if exists %1$s_insert on daybench.%1$I', t);
    execute format('create policy %1$s_insert on daybench.%1$I for insert to authenticated with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()))', t);
    execute format('drop policy if exists %1$s_update on daybench.%1$I', t);
    execute format('create policy %1$s_update on daybench.%1$I for update to authenticated using (daybench.can_write_trip(trip_id)) with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()))', t);
    execute format('revoke all on daybench.%1$I from public, anon', t);
    execute format('grant select, insert, update on daybench.%1$I to authenticated', t);
    execute format('grant all on daybench.%1$I to service_role', t);
  end loop;
end $$;
